import { and, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { getEnv } from "../config/env.js";
import { getDb } from "../db/client.js";
import {
  automationRules,
  automationRuns,
  leadEvents,
  leads,
  notifications,
  organizations,
  scheduledJobs,
  settings,
  tasks,
} from "../db/schema/index.js";
import {
  automationActionSchema,
  automationConditionsSchema,
  computeScaledDelayMs,
  createNotificationsForTargetTx,
  executeRemainingActionsTx,
  type AutomationAction,
} from "../automation/index.js";
import { purgeExpiredIntegrationEvents } from "../modules/integrations/retention.js";
import { releaseExpiredHolds } from "../modules/inventory/holds.service.js";
import { dispatchVisitRemindersTx } from "../modules/visits/reminders.js";

export interface SchedulerTickSummary {
  tickAt: string;
  source: "cron" | "demo_poll" | "manual";
  dueJobsProcessed: number;
  holdsReleased: number;
  slaBreachesAlerted: number;
  followUpJobsExecuted: number;
  overdueTasksAlerted: number;
  visitRemindersSent: number;
  expiredIntegrationEventsPurged: number;
}

const DEFAULT_SLA_UNTOUCHED_MINUTES = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

async function getOrgSlaMinutes(orgId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(
      and(eq(settings.orgId, orgId), eq(settings.key, "sla_untouched_minutes")),
    )
    .limit(1);

  if (row?.value && typeof row.value === "object" && "minutes" in row.value) {
    const mins = Number((row.value as { minutes?: unknown }).minutes);
    if (Number.isFinite(mins) && mins >= 1 && mins <= 1440) {
      return Math.round(mins);
    }
  }
  return DEFAULT_SLA_UNTOUCHED_MINUTES;
}

function parseActions(raw: unknown): AutomationAction[] {
  if (!Array.isArray(raw)) return [];
  const out: AutomationAction[] = [];
  for (const item of raw) {
    const parsed = automationActionSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/**
 * Idempotent, concurrency-safe scheduler tick called by `/api/cron/tick`,
 * DEMO_MODE client polling, and Demo Control "Run now".
 */
export async function runSchedulerTick(params?: {
  orgId?: string;
  now?: Date;
  source?: "cron" | "demo_poll" | "manual";
}): Promise<SchedulerTickSummary> {
  const db = getDb();
  const env = getEnv();
  const now = params?.now ?? new Date();
  const source = params?.source ?? "cron";

  const orgRows = params?.orgId
    ? [{ id: params.orgId }]
    : await db.select({ id: organizations.id }).from(organizations);

  let dueJobsProcessed = 0;
  let holdsReleased = 0;
  let slaBreachesAlerted = 0;
  let followUpJobsExecuted = 0;
  let overdueTasksAlerted = 0;
  let visitRemindersSent = 0;
  let expiredIntegrationEventsPurged = 0;

  for (const { id: orgId } of orgRows) {
    // 1. Release expired holds via conditional UPDATE ... RETURNING (concurrency-safe)
    const released = await releaseExpiredHolds(orgId);
    holdsReleased += released;
    if (released > 0) {
      const [holdRule] = await db
        .select({ id: automationRules.id, name: automationRules.name })
        .from(automationRules)
        .where(
          and(
            eq(automationRules.orgId, orgId),
            eq(automationRules.trigger, "hold_expiring"),
            eq(automationRules.isEnabled, true),
          ),
        )
        .limit(1);

      if (holdRule) {
        await db.insert(automationRuns).values({
          orgId,
          ruleId: holdRule.id,
          status: "success",
          inputs: { trigger: "hold_expiring", source },
          decisions: { releasedCount: released },
          outcome: `Auto-released ${released} expired hold(s)`,
          executedAt: now,
        });
        await db
          .update(automationRules)
          .set({
            runsCount: sql`${automationRules.runsCount} + 1`,
            lastRunAt: now,
            updatedAt: now,
          })
          .where(eq(automationRules.id, holdRule.id));
      }
    }

    // 2. Claim and process due scheduled_jobs with FOR UPDATE SKIP LOCKED
    const dueJobs = await db.transaction(async (tx) => {
      const pending = await tx
        .select()
        .from(scheduledJobs)
        .where(
          and(
            eq(scheduledJobs.orgId, orgId),
            eq(scheduledJobs.status, "pending"),
            lte(scheduledJobs.runAt, now),
          ),
        )
        .for("update", { skipLocked: true })
        .limit(25);

      if (pending.length === 0) return [];

      await tx
        .update(scheduledJobs)
        .set({
          status: "processing",
          lockedAt: now,
          attempts: sql`${scheduledJobs.attempts} + 1`,
        })
        .where(
          inArray(
            scheduledJobs.id,
            pending.map((j) => j.id),
          ),
        );
      return pending;
    });

    for (const job of dueJobs) {
      try {
        const payload = (job.payload ?? {}) as {
          ruleId?: string;
          ruleName?: string;
          leadId?: string | null;
          actions?: unknown;
        };
        const actions = parseActions(payload.actions);
        const ruleId = payload.ruleId ?? job.id;
        const ruleName = payload.ruleName ?? "Scheduled Automation";

        const steps = await db.transaction(async (tx) => {
          const logs = await executeRemainingActionsTx({
            tx,
            orgId,
            ruleId,
            ruleName,
            actions,
            leadId: payload.leadId ?? null,
            now,
            jobKeyPrefix: `job:${job.id}`,
          });
          await tx
            .update(scheduledJobs)
            .set({ status: "completed", completedAt: now, lastError: null })
            .where(eq(scheduledJobs.id, job.id));
          return logs;
        });

        if (payload.ruleId) {
          await db.insert(automationRuns).values({
            orgId,
            ruleId: payload.ruleId,
            leadId: payload.leadId ?? null,
            status: "success",
            inputs: { scheduledJobId: job.id, source },
            decisions: { steps },
            outcome:
              steps.map((s) => s.detail).join(" | ").slice(0, 400) ||
              `Completed scheduled job ${job.jobType}`,
            executedAt: now,
          });
        }
        dueJobsProcessed += 1;
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : "Scheduled job failure";
        await db
          .update(scheduledJobs)
          .set({
            status: "failed",
            lastError: errMsg.slice(0, 500),
          })
          .where(eq(scheduledJobs.id, job.id));
      }
    }

    // 3. Per-org sweep under transaction advisory lock (prevents duplicate SLA/overdue runs)
    const slaMinutes = await getOrgSlaMinutes(orgId);
    const scaledSlaMs = computeScaledDelayMs(slaMinutes * 60_000, {
      demoMode: env.DEMO_MODE,
      timeScale: env.DEMO_TIME_SCALE,
    });
    const slaCutoff = new Date(now.getTime() - scaledSlaMs);

    const sweepResult = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`m6-sweep:${orgId}`}))`,
      );

      let slaCount = 0;
      let cadenceCount = 0;
      let overdueCount = 0;

      // 3a. Untouched-lead SLA alerts
      const slaRules = await tx
        .select()
        .from(automationRules)
        .where(
          and(
            eq(automationRules.orgId, orgId),
            eq(automationRules.trigger, "no_activity_for"),
            eq(automationRules.isEnabled, true),
          ),
        );

      const slaRule = slaRules.find((r) => {
        const parsed = automationConditionsSchema.safeParse(r.conditions ?? {});
        return parsed.success && parsed.data.minutes !== undefined;
      });

      if (slaRule) {
        const breachedLeads = await tx
          .select()
          .from(leads)
          .where(
            and(
              eq(leads.orgId, orgId),
              eq(leads.stage, "new"),
              eq(leads.status, "active"),
              isNull(leads.firstResponseAt),
              isNull(leads.slaBreachedAt),
              lte(leads.createdAt, slaCutoff),
            ),
          )
          .for("update", { skipLocked: true })
          .limit(30);

        for (const lead of breachedLeads) {
          await tx
            .update(leads)
            .set({ slaBreachedAt: now, updatedAt: now })
            .where(eq(leads.id, lead.id));

          await tx.insert(leadEvents).values({
            orgId,
            leadId: lead.id,
            eventType: "sla_breached",
            summary: `Untouched lead SLA breached (${slaMinutes}m threshold)`,
            metadata: { ruleId: slaRule.id, slaMinutes, source },
          });

          await createNotificationsForTargetTx({
            tx,
            orgId,
            target: "owner_and_manager",
            leadOwnerId: lead.ownerId,
            type: "sla_breach",
            title: `SLA Breach: ${lead.fullName}`,
            body: `Untouched new lead past ${slaMinutes}-minute first-response SLA.`,
            linkUrl: `/leads/${lead.id}`,
          });

          await tx.insert(automationRuns).values({
            orgId,
            ruleId: slaRule.id,
            leadId: lead.id,
            status: "success",
            inputs: { trigger: "no_activity_for", slaMinutes, source },
            decisions: { breached: true },
            outcome: `Triggered SLA breach alert for ${lead.fullName}`,
            executedAt: now,
          });
          slaCount += 1;
        }

        if (slaCount > 0) {
          await tx
            .update(automationRules)
            .set({
              runsCount: sql`${automationRules.runsCount} + ${slaCount}`,
              lastRunAt: now,
              updatedAt: now,
            })
            .where(eq(automationRules.id, slaRule.id));
        }
      }

      // 3b. Follow-up cadence rules (e.g., Day 1, 3, 7 inactivity)
      const cadenceRules = slaRules.filter((r) => {
        const parsed = automationConditionsSchema.safeParse(r.conditions ?? {});
        return parsed.success && Array.isArray(parsed.data.days) && parsed.data.days.length > 0;
      });
      const lookbackFloor = new Date(now.getTime() - 14 * DAY_MS);

      for (const rule of cadenceRules) {
        const parsed = automationConditionsSchema.safeParse(rule.conditions ?? {});
        const daysList = parsed.success ? (parsed.data.days ?? []) : [];
        const actions = parseActions(rule.actions);

        for (const dayNum of daysList) {
          const scaledCadenceMs = computeScaledDelayMs(dayNum * DAY_MS, {
            demoMode: env.DEMO_MODE,
            timeScale: env.DEMO_TIME_SCALE,
          });
          const inactivityCutoff = new Date(now.getTime() - scaledCadenceMs);

          const inactiveLeads = await tx
            .select()
            .from(leads)
            .where(
              and(
                eq(leads.orgId, orgId),
                eq(leads.status, "active"),
                ne(leads.stage, "booked"),
                ne(leads.stage, "lost"),
                gte(leads.lastActivityAt, lookbackFloor),
                lte(leads.lastActivityAt, inactivityCutoff),
              ),
            )
            .limit(15);

          for (const lead of inactiveLeads) {
            const key = `cadence:${rule.id}:${lead.id}:day:${dayNum}`;
            const [marker] = await tx
              .insert(scheduledJobs)
              .values({
                orgId,
                jobType: "followup_cadence_step",
                idempotencyKey: key,
                payload: { ruleId: rule.id, leadId: lead.id, day: dayNum },
                runAt: now,
                status: "completed",
                completedAt: now,
              })
              .onConflictDoNothing()
              .returning({ id: scheduledJobs.id });

            if (!marker) continue;

            const logs = await executeRemainingActionsTx({
              tx,
              orgId,
              ruleId: rule.id,
              ruleName: `${rule.name} (Day ${dayNum})`,
              actions,
              leadId: lead.id,
              now,
              jobKeyPrefix: key,
            });

            await tx.insert(automationRuns).values({
              orgId,
              ruleId: rule.id,
              leadId: lead.id,
              status: "success",
              inputs: { trigger: "no_activity_for", day: dayNum, source },
              decisions: { steps: logs },
              outcome: `Day ${dayNum} follow-up cadence executed for ${lead.fullName}`,
              executedAt: now,
            });
            cadenceCount += 1;
          }
        }
      }

      // 3c. Overdue task alerts (at most once per task via idempotency key)
      const overdueTasks = await tx
        .select({
          id: tasks.id,
          leadId: tasks.leadId,
          assignedToId: tasks.assignedToId,
          title: tasks.title,
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.orgId, orgId),
            eq(tasks.status, "open"),
            lte(tasks.dueAt, now),
          ),
        )
        .limit(20);

      for (const task of overdueTasks) {
        if (!task.assignedToId) continue;
        const [marker] = await tx
          .insert(scheduledJobs)
          .values({
            orgId,
            jobType: "task_overdue_alert",
            idempotencyKey: `task_overdue:${task.id}`,
            payload: { taskId: task.id, leadId: task.leadId },
            runAt: now,
            status: "completed",
            completedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: scheduledJobs.id });

        if (!marker) continue;

        await tx.insert(notifications).values({
          orgId,
          userId: task.assignedToId,
          type: "task_overdue",
          title: `Overdue Task: ${task.title.slice(0, 90)}`,
          body: "Follow-up task has passed its scheduled due time.",
          linkUrl: `/leads/${task.leadId}`,
        });
        overdueCount += 1;
      }

      const visitRemindersCount = await dispatchVisitRemindersTx({
        tx,
        orgId,
        now,
        demoMode: env.DEMO_MODE,
        timeScale: env.DEMO_TIME_SCALE,
        source,
      });

      return { slaCount, cadenceCount, overdueCount, visitRemindersCount };
    });

    slaBreachesAlerted += sweepResult.slaCount;
    followUpJobsExecuted += sweepResult.cadenceCount;
    overdueTasksAlerted += sweepResult.overdueCount;
    visitRemindersSent += sweepResult.visitRemindersCount;

    // 4. Purge webhook payloads older than org's retention policy
    const purgeRes = await purgeExpiredIntegrationEvents({ orgId, now });
    expiredIntegrationEventsPurged += purgeRes.deletedCount;
  }

  return {
    tickAt: now.toISOString(),
    source,
    dueJobsProcessed,
    holdsReleased,
    slaBreachesAlerted,
    followUpJobsExecuted,
    overdueTasksAlerted,
    visitRemindersSent,
    expiredIntegrationEventsPurged,
  };
}
