import { and, count, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  automationRules,
  automationRuns,
  leads,
  scheduledJobs,
  settings,
} from "../../db/schema/index.js";
import {
  DEFAULT_WORKING_HOURS_IST,
  dryRunAutomationRule,
} from "../../automation/index.js";
import { runSchedulerTick } from "../../jobs/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import type {
  createAutomationRuleBodySchema,
  dryRunRuleBodySchema,
  listAutomationRunsQuerySchema,
  slaSettingsSchema,
  updateAutomationRuleBodySchema,
} from "./schemas.js";

const lastDemoPollByOrg = new Map<string, number>();
const DEMO_POLL_THROTTLE_MS = 10_000;

function assertAutomationsAccess(user: AuthUserContext): string {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Automations are restricted to Owner/Admin and Manager roles",
      403,
    );
  }
  return user.orgId;
}

function serializeRule(row: typeof automationRules.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isEnabled: row.isEnabled,
    trigger: row.trigger as
      | "lead_created"
      | "stage_changed"
      | "message_received"
      | "no_activity_for"
      | "visit_in"
      | "hold_expiring"
      | "task_overdue",
    conditions: (row.conditions ?? {}) as Record<string, unknown>,
    actions: Array.isArray(row.actions)
      ? (row.actions as Array<Record<string, unknown>>)
      : [],
    runsCount: row.runsCount,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAutomationRulesService(user: AuthUserContext) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();
  const rows = await db
    .select()
    .from(automationRules)
    .where(eq(automationRules.orgId, orgId))
    .orderBy(desc(automationRules.isEnabled), desc(automationRules.runsCount));

  return { items: rows.map(serializeRule) };
}

export async function createAutomationRuleService(
  user: AuthUserContext,
  body: z.infer<typeof createAutomationRuleBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();
  const [created] = await db
    .insert(automationRules)
    .values({
      orgId,
      name: body.name,
      description: body.description ?? null,
      isEnabled: body.isEnabled,
      trigger: body.trigger,
      conditions: body.conditions,
      actions: body.actions,
    })
    .returning();

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "automation_rule_created",
    targetType: "automation_rule",
    targetId: created!.id,
    ipAddress,
    metadata: { name: created!.name, trigger: created!.trigger },
  });

  return serializeRule(created!);
}

export async function updateAutomationRuleService(
  user: AuthUserContext,
  ruleId: string,
  body: z.infer<typeof updateAutomationRuleBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();

  const [existing] = await db
    .select()
    .from(automationRules)
    .where(
      and(eq(automationRules.id, ruleId), eq(automationRules.orgId, orgId)),
    )
    .limit(1);

  if (!existing) {
    throw new AuthorizationError("Automation rule not found", 404);
  }

  const [updated] = await db
    .update(automationRules)
    .set({
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
      ...(body.trigger !== undefined ? { trigger: body.trigger } : {}),
      ...(body.conditions !== undefined ? { conditions: body.conditions } : {}),
      ...(body.actions !== undefined ? { actions: body.actions } : {}),
      updatedAt: new Date(),
    })
    .where(eq(automationRules.id, ruleId))
    .returning();

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "automation_rule_updated",
    targetType: "automation_rule",
    targetId: ruleId,
    ipAddress,
    metadata: { isEnabled: updated!.isEnabled, trigger: updated!.trigger },
  });

  return serializeRule(updated!);
}

export async function deleteAutomationRuleService(
  user: AuthUserContext,
  ruleId: string,
  ipAddress: string | null,
) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();

  const [deleted] = await db
    .delete(automationRules)
    .where(
      and(eq(automationRules.id, ruleId), eq(automationRules.orgId, orgId)),
    )
    .returning({ id: automationRules.id, name: automationRules.name });

  if (!deleted) {
    throw new AuthorizationError("Automation rule not found", 404);
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "automation_rule_deleted",
    targetType: "automation_rule",
    targetId: ruleId,
    ipAddress,
    metadata: { name: deleted.name },
  });

  return { ok: true };
}

export async function dryRunRuleService(
  user: AuthUserContext,
  ruleId: string,
  body: z.infer<typeof dryRunRuleBodySchema>,
) {
  const orgId = assertAutomationsAccess(user);
  const res = await dryRunAutomationRule({
    orgId,
    ruleId,
    leadId: body.leadId,
    sampleMessageBody: body.sampleMessageBody,
  });

  if (!res) {
    throw new AuthorizationError("Rule or target lead not found", 404);
  }
  return res;
}

export async function listAutomationRunsService(
  user: AuthUserContext,
  query: z.infer<typeof listAutomationRunsQuerySchema>,
) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();

  const countRows = await db
    .select({ status: automationRuns.status, cnt: count() })
    .from(automationRuns)
    .where(eq(automationRuns.orgId, orgId))
    .groupBy(automationRuns.status);

  const statusCounts = { success: 0, skipped: 0, failed: 0 };
  for (const r of countRows) {
    statusCounts[r.status] = Number(r.cnt);
  }

  const conditions: SQL[] = [eq(automationRuns.orgId, orgId)];
  if (query.ruleId) conditions.push(eq(automationRuns.ruleId, query.ruleId));
  if (query.status) conditions.push(eq(automationRuns.status, query.status));
  if (query.trigger) conditions.push(eq(automationRules.trigger, query.trigger));
  if (query.dateFrom) {
    const d = new Date(query.dateFrom);
    if (!Number.isNaN(d.getTime())) conditions.push(gte(automationRuns.executedAt, d));
  }
  if (query.dateTo) {
    const d = new Date(query.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      conditions.push(lte(automationRuns.executedAt, d));
    }
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.pageSize;

  const [[totalRow], rows] = await Promise.all([
    db
      .select({ value: count() })
      .from(automationRuns)
      .innerJoin(automationRules, eq(automationRuns.ruleId, automationRules.id))
      .where(whereClause),
    db
      .select({
        run: automationRuns,
        ruleName: automationRules.name,
        trigger: automationRules.trigger,
        leadName: leads.fullName,
      })
      .from(automationRuns)
      .innerJoin(automationRules, eq(automationRuns.ruleId, automationRules.id))
      .leftJoin(leads, eq(automationRuns.leadId, leads.id))
      .where(whereClause)
      .orderBy(desc(automationRuns.executedAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    page: query.page,
    pageSize: query.pageSize,
    total: Number(totalRow?.value ?? 0),
    statusCounts,
    items: rows.map((r) => ({
      id: r.run.id,
      ruleId: r.run.ruleId,
      ruleName: r.ruleName,
      trigger: r.trigger,
      leadId: r.run.leadId,
      leadName: r.leadName,
      status: r.run.status,
      outcome: r.run.outcome,
      inputs: (r.run.inputs ?? null) as Record<string, unknown> | null,
      decisions: (r.run.decisions ?? null) as Record<string, unknown> | null,
      executedAt: r.run.executedAt.toISOString(),
    })),
  };
}

export async function listScheduledJobsService(user: AuthUserContext) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();
  const rows = await db
    .select()
    .from(scheduledJobs)
    .where(eq(scheduledJobs.orgId, orgId))
    .orderBy(desc(scheduledJobs.createdAt))
    .limit(50);

  return {
    items: rows.map((j) => ({
      id: j.id,
      jobType: j.jobType,
      idempotencyKey: j.idempotencyKey,
      status: j.status,
      attempts: j.attempts,
      lastError: j.lastError,
      runAt: j.runAt.toISOString(),
      completedAt: j.completedAt ? j.completedAt.toISOString() : null,
      createdAt: j.createdAt.toISOString(),
    })),
  };
}

export async function getSlaSettingsService(user: AuthUserContext) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.orgId, orgId));

  const slaRow = rows.find((r) => r.key === "sla_untouched_minutes");
  const whRow = rows.find((r) => r.key === "working_hours_ist");

  const slaMinutes =
    slaRow?.value && typeof slaRow.value === "object" && "minutes" in slaRow.value
      ? Number((slaRow.value as { minutes?: unknown }).minutes) || 15
      : 15;

  const workingHours =
    whRow?.value &&
    typeof whRow.value === "object" &&
    "start" in whRow.value &&
    "end" in whRow.value &&
    "days" in whRow.value
      ? (whRow.value as typeof DEFAULT_WORKING_HOURS_IST)
      : DEFAULT_WORKING_HOURS_IST;

  return { slaMinutes, workingHours };
}

export async function updateSlaSettingsService(
  user: AuthUserContext,
  body: z.infer<typeof slaSettingsSchema>,
  ipAddress: string | null,
) {
  const orgId = assertAutomationsAccess(user);
  const db = getDb();
  const now = new Date();

  await db
    .insert(settings)
    .values({
      orgId,
      key: "sla_untouched_minutes",
      value: { minutes: body.slaMinutes },
      updatedById: user.id,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [settings.orgId, settings.key],
      set: {
        value: { minutes: body.slaMinutes },
        updatedById: user.id,
        updatedAt: now,
      },
    });

  await db
    .insert(settings)
    .values({
      orgId,
      key: "working_hours_ist",
      value: body.workingHours,
      updatedById: user.id,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [settings.orgId, settings.key],
      set: {
        value: body.workingHours,
        updatedById: user.id,
        updatedAt: now,
      },
    });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "sla_settings_updated",
    targetType: "settings",
    targetId: orgId,
    ipAddress,
    metadata: body,
  });

  return body;
}

export async function runManualOrDemoTickService(
  user: AuthUserContext,
  mode: "demo_poll" | "manual",
  ipAddress: string | null,
) {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  const env = getEnv();
  const orgId = user.orgId;

  if (mode === "demo_poll") {
    if (!env.DEMO_MODE) {
      throw new AuthorizationError(
        "Client poll tick is only available in DEMO_MODE",
        403,
      );
    }
    const nowMs = Date.now();
    const lastMs = lastDemoPollByOrg.get(orgId) ?? 0;
    if (nowMs - lastMs < DEMO_POLL_THROTTLE_MS) {
      return {
        ok: true,
        skippedByThrottle: true,
        tickAt: new Date(nowMs).toISOString(),
        source: "demo_poll" as const,
        dueJobsProcessed: 0,
        holdsReleased: 0,
        slaBreachesAlerted: 0,
        followUpJobsExecuted: 0,
        overdueTasksAlerted: 0,
        visitRemindersSent: 0,
        expiredIntegrationEventsPurged: 0,
      };
    }
    lastDemoPollByOrg.set(orgId, nowMs);
  } else if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Only Owner/Admin or Manager can manually run scheduler ticks",
      403,
    );
  }

  const summary = await runSchedulerTick({ orgId, source: mode });

  if (mode === "manual") {
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "scheduler_tick_manual",
      targetType: "scheduler",
      targetId: orgId,
      ipAddress,
      metadata: { ...summary },
    });
  }

  return {
    ok: true,
    skippedByThrottle: false,
    ...summary,
  };
}
