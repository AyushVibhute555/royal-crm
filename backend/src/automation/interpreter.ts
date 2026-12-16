import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import {
  automationRules,
  automationRuns,
  leads,
  settings,
} from "../db/schema/index.js";
import {
  DEFAULT_WORKING_HOURS_IST,
  evaluateRuleConditions,
} from "./conditions.js";
import { executeRemainingActionsTx, type ActionStepLog } from "./actions.js";
import {
  automationActionSchema,
  automationConditionsSchema,
  type AutomationAction,
  type AutomationTrigger,
  type WorkingHoursSetting,
} from "./types.js";

async function loadWorkingHoursIst(orgId: string): Promise<WorkingHoursSetting> {
  const db = getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(
      and(eq(settings.orgId, orgId), eq(settings.key, "working_hours_ist")),
    )
    .limit(1);

  if (row?.value && typeof row.value === "object") {
    const val = row.value as Partial<WorkingHoursSetting>;
    if (
      typeof val.start === "string" &&
      typeof val.end === "string" &&
      Array.isArray(val.days)
    ) {
      return {
        start: val.start,
        end: val.end,
        days: val.days.filter((d): d is number => typeof d === "number"),
      };
    }
  }
  return DEFAULT_WORKING_HOURS_IST;
}

function parseRuleActions(raw: unknown): AutomationAction[] {
  if (!Array.isArray(raw)) return [];
  const parsed: AutomationAction[] = [];
  for (const item of raw) {
    const res = automationActionSchema.safeParse(item);
    if (res.success) parsed.push(res.data);
  }
  return parsed;
}

export async function triggerAutomationsForEvent(params: {
  orgId: string;
  trigger: AutomationTrigger;
  leadId?: string;
  messageBody?: string | null;
  stageFrom?: string;
  stageTo?: string;
  now?: Date;
}): Promise<{ executedRuleCount: number }> {
  const db = getDb();
  const now = params.now ?? new Date();
  const rules = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.orgId, params.orgId),
        eq(automationRules.trigger, params.trigger),
        eq(automationRules.isEnabled, true),
      ),
    );

  if (rules.length === 0) {
    return { executedRuleCount: 0 };
  }

  const workingHours = await loadWorkingHoursIst(params.orgId);
  const [leadRow] = params.leadId
    ? await db
        .select()
        .from(leads)
        .where(and(eq(leads.id, params.leadId), eq(leads.orgId, params.orgId)))
        .limit(1)
    : [];

  let executedRuleCount = 0;

  for (const rule of rules) {
    const parsedConds = automationConditionsSchema.safeParse(rule.conditions ?? {});
    const conditions = parsedConds.success ? parsedConds.data : {};
    const actions = parseRuleActions(rule.actions);

    const evalRes = evaluateRuleConditions({
      conditions,
      lead: leadRow
        ? {
            source: leadRow.source,
            projectId: leadRow.projectId,
            preferredLanguage: leadRow.preferredLanguage,
            locality: leadRow.locality,
            budgetMinInr: leadRow.budgetMinInr ? Number(leadRow.budgetMinInr) : null,
            budgetMaxInr: leadRow.budgetMaxInr ? Number(leadRow.budgetMaxInr) : null,
            stage: leadRow.stage,
            tags: leadRow.tags ?? [],
            ownerId: leadRow.ownerId,
          }
        : null,
      messageBody: params.messageBody,
      now,
      workingHours,
    });

    if (!evalRes.matched) {
      await db.insert(automationRuns).values({
        orgId: params.orgId,
        ruleId: rule.id,
        leadId: params.leadId ?? null,
        status: "skipped",
        inputs: {
          trigger: params.trigger,
          leadId: params.leadId ?? null,
          stageFrom: params.stageFrom ?? null,
          stageTo: params.stageTo ?? null,
        },
        decisions: { matched: false, checks: evalRes.checks },
        outcome: `Skipped "${rule.name}": condition check did not match`,
        executedAt: now,
      });
      continue;
    }

    try {
      const stepLogs = await db.transaction(async (tx) => {
        const steps = await executeRemainingActionsTx({
          tx,
          orgId: params.orgId,
          ruleId: rule.id,
          ruleName: rule.name,
          actions,
          leadId: params.leadId ?? null,
          now,
        });

        await tx
          .update(automationRules)
          .set({
            runsCount: sql`${automationRules.runsCount} + 1`,
            lastRunAt: now,
            updatedAt: now,
          })
          .where(eq(automationRules.id, rule.id));

        return steps;
      });

      const hasFailure = stepLogs.some((s) => s.status === "failed");
      const allSkipped =
        stepLogs.length > 0 && stepLogs.every((s) => s.status === "skipped");
      const runStatus = hasFailure
        ? "failed"
        : allSkipped
          ? "skipped"
          : "success";

      await db.insert(automationRuns).values({
        orgId: params.orgId,
        ruleId: rule.id,
        leadId: params.leadId ?? null,
        status: runStatus,
        inputs: {
          trigger: params.trigger,
          leadId: params.leadId ?? null,
          matchedKeywords: evalRes.matchedKeywords,
        },
        decisions: { matched: true, checks: evalRes.checks, steps: stepLogs },
        outcome:
          stepLogs.map((s) => s.detail).join(" | ").slice(0, 400) ||
          `Executed "${rule.name}"`,
        executedAt: now,
      });
      executedRuleCount += 1;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Automation execution error";
      await db.insert(automationRuns).values({
        orgId: params.orgId,
        ruleId: rule.id,
        leadId: params.leadId ?? null,
        status: "failed",
        inputs: { trigger: params.trigger, leadId: params.leadId ?? null },
        decisions: { matched: true, checks: evalRes.checks, error: errMsg },
        outcome: `Failed "${rule.name}": ${errMsg.slice(0, 300)}`,
        executedAt: now,
      });
    }
  }

  return { executedRuleCount };
}

/**
 * Non-throwing wrapper for lead/webhook/inbox/booking lifecycle call sites so
 * any unexpected rule failure is captured cleanly without rejecting user flows.
 */
export async function safeTriggerAutomations(
  params: Parameters<typeof triggerAutomationsForEvent>[0],
): Promise<void> {
  try {
    await triggerAutomationsForEvent(params);
  } catch {
    // Failures inside individual rules are already recorded in automation_runs.
  }
}

/**
 * Pure non-mutating "Test on a lead" simulator for the /automations builder.
 */
export async function dryRunAutomationRule(params: {
  orgId: string;
  ruleId: string;
  leadId: string;
  sampleMessageBody?: string;
  now?: Date;
}) {
  const db = getDb();
  const now = params.now ?? new Date();
  const [[rule], [leadRow], workingHours] = await Promise.all([
    db
      .select()
      .from(automationRules)
      .where(
        and(
          eq(automationRules.id, params.ruleId),
          eq(automationRules.orgId, params.orgId),
        ),
      )
      .limit(1),
    db
      .select()
      .from(leads)
      .where(and(eq(leads.id, params.leadId), eq(leads.orgId, params.orgId)))
      .limit(1),
    loadWorkingHoursIst(params.orgId),
  ]);

  if (!rule || !leadRow) {
    return null;
  }

  const parsedConds = automationConditionsSchema.safeParse(rule.conditions ?? {});
  const conditions = parsedConds.success ? parsedConds.data : {};
  const actions = parseRuleActions(rule.actions);

  const evalRes = evaluateRuleConditions({
    conditions,
    lead: {
      source: leadRow.source,
      projectId: leadRow.projectId,
      preferredLanguage: leadRow.preferredLanguage,
      locality: leadRow.locality,
      budgetMinInr: leadRow.budgetMinInr ? Number(leadRow.budgetMinInr) : null,
      budgetMaxInr: leadRow.budgetMaxInr ? Number(leadRow.budgetMaxInr) : null,
      stage: leadRow.stage,
      tags: leadRow.tags ?? [],
      ownerId: leadRow.ownerId,
    },
    messageBody: params.sampleMessageBody ?? null,
    now,
    workingHours,
  });

  const plannedSteps: ActionStepLog[] = actions.map((action) => ({
    action,
    status: evalRes.matched ? "planned" : "skipped",
    detail: evalRes.matched
      ? `Would execute ${action.type}`
      : `Skipped because rule conditions did not match`,
  }));

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    trigger: rule.trigger,
    isEnabled: rule.isEnabled,
    leadId: leadRow.id,
    leadName: leadRow.fullName,
    wouldMatch: evalRes.matched,
    matchedKeywords: evalRes.matchedKeywords,
    checks: evalRes.checks,
    plannedSteps,
    simulatedAt: now.toISOString(),
  };
}
