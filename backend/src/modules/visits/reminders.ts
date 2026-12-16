import { and, eq, gt, lte } from "drizzle-orm";
import type { getDb } from "../../db/client.js";
import {
  automationRules,
  automationRuns,
  leadEvents,
  leads,
  projects,
  siteVisits,
} from "../../db/schema/index.js";
import {
  computeScaledDelayMs,
  createNotificationsForTargetTx,
  dispatchAutomatedTemplateStep,
} from "../../automation/index.js";

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

const HOUR_MS = 60 * 60 * 1000;

/**
 * Idempotently dispatches 24-hour and 2-hour reminders for upcoming scheduled
 * site visits inside the M6 scheduler sweep transaction.
 */
export async function dispatchVisitRemindersTx(params: {
  tx: DbTx;
  orgId: string;
  now: Date;
  demoMode: boolean;
  timeScale: number;
  source: "cron" | "demo_poll" | "manual";
}): Promise<number> {
  const { tx, orgId, now, demoMode, timeScale, source } = params;

  const [visitRule] = await tx
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.orgId, orgId),
        eq(automationRules.trigger, "visit_in"),
        eq(automationRules.isEnabled, true),
      ),
    )
    .limit(1);

  if (!visitRule) return 0;

  const cutoff24h = new Date(
    now.getTime() +
      computeScaledDelayMs(24 * HOUR_MS, { demoMode, timeScale }),
  );
  const cutoff2h = new Date(
    now.getTime() +
      computeScaledDelayMs(2 * HOUR_MS, { demoMode, timeScale }),
  );

  let remindersSent = 0;

  // 24h reminders
  const due24 = await tx
    .update(siteVisits)
    .set({ reminder24hSent: true, updatedAt: now })
    .where(
      and(
        eq(siteVisits.orgId, orgId),
        eq(siteVisits.outcome, "scheduled"),
        eq(siteVisits.reminder24hSent, false),
        gt(siteVisits.scheduledAt, now),
        lte(siteVisits.scheduledAt, cutoff24h),
      ),
    )
    .returning();

  for (const visit of due24) {
    const [leadRow] = await tx
      .select({
        fullName: leads.fullName,
        ownerId: leads.ownerId,
      })
      .from(leads)
      .where(eq(leads.id, visit.leadId))
      .limit(1);

    const [projRow] = await tx
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, visit.projectId))
      .limit(1);

    await createNotificationsForTargetTx({
      tx,
      orgId,
      target: "owner_and_manager",
      leadOwnerId: visit.assignedToId ?? leadRow?.ownerId ?? null,
      type: "visit_reminder_24h",
      title: `24h Visit Reminder: ${leadRow?.fullName ?? "Buyer"}`,
      body: `${projRow?.name ?? "Project"} · ${visit.slotLabel} (${visit.pickupPoint ?? "Direct"})`,
      linkUrl: "/visits",
    });

    const tplStep = await dispatchAutomatedTemplateStep({
      tx,
      orgId,
      ruleId: `${visitRule.id}:24h`,
      leadId: visit.leadId,
      templateKey: "visit_reminder",
      now,
    });

    await tx.insert(leadEvents).values({
      orgId,
      leadId: visit.leadId,
      eventType: "visit_reminder_24h",
      summary: `Dispatched 24h site visit reminder (${visit.slotLabel})`,
      metadata: { siteVisitId: visit.id, templateStatus: tplStep.status },
    });

    await tx.insert(automationRuns).values({
      orgId,
      ruleId: visitRule.id,
      leadId: visit.leadId,
      status: tplStep.status === "failed" ? "failed" : "success",
      inputs: { trigger: "visit_in", window: "24h", visitId: visit.id, source },
      decisions: { templateStep: tplStep },
      outcome: `24h reminder processed (${tplStep.detail})`,
      executedAt: now,
    });
    remindersSent += 1;
  }

  // 2h reminders
  const due2h = await tx
    .update(siteVisits)
    .set({ reminder2hSent: true, updatedAt: now })
    .where(
      and(
        eq(siteVisits.orgId, orgId),
        eq(siteVisits.outcome, "scheduled"),
        eq(siteVisits.reminder2hSent, false),
        gt(siteVisits.scheduledAt, now),
        lte(siteVisits.scheduledAt, cutoff2h),
      ),
    )
    .returning();

  for (const visit of due2h) {
    const [leadRow] = await tx
      .select({ fullName: leads.fullName, ownerId: leads.ownerId })
      .from(leads)
      .where(eq(leads.id, visit.leadId))
      .limit(1);

    await createNotificationsForTargetTx({
      tx,
      orgId,
      target: "owner_and_manager",
      leadOwnerId: visit.assignedToId ?? leadRow?.ownerId ?? null,
      type: "visit_reminder_2h",
      title: `2h Cab & Pickup Reminder: ${leadRow?.fullName ?? "Buyer"}`,
      body: `Upcoming visit ${visit.slotLabel} · Pickup: ${visit.pickupPoint ?? "Direct"}`,
      linkUrl: "/visits",
    });

    await tx.insert(leadEvents).values({
      orgId,
      leadId: visit.leadId,
      eventType: "visit_reminder_2h",
      summary: `Dispatched 2h pickup reminder (${visit.pickupPoint ?? visit.slotLabel})`,
      metadata: { siteVisitId: visit.id },
    });

    await tx.insert(automationRuns).values({
      orgId,
      ruleId: visitRule.id,
      leadId: visit.leadId,
      status: "success",
      inputs: { trigger: "visit_in", window: "2h", visitId: visit.id, source },
      decisions: { notified: true },
      outcome: `2h visit pickup reminder sent for ${leadRow?.fullName ?? "Buyer"}`,
      executedAt: now,
    });
    remindersSent += 1;
  }

  return remindersSent;
}
