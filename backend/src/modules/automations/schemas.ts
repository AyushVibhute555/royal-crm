import { z } from "zod";
import {
  AUTOMATION_TRIGGERS,
  automationActionSchema,
  automationConditionsSchema,
} from "../../automation/index.js";

export const ruleIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const automationRuleItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  isEnabled: z.boolean(),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.record(z.string(), z.unknown()),
  actions: z.array(z.record(z.string(), z.unknown())),
  runsCount: z.number().int(),
  lastRunAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const createAutomationRuleBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().nullable(),
  isEnabled: z.boolean().default(true),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: automationConditionsSchema.default({}),
  actions: z.array(automationActionSchema).min(1).max(8),
});

export const updateAutomationRuleBodySchema = createAutomationRuleBodySchema.partial();

export const dryRunRuleBodySchema = z.object({
  leadId: z.string().uuid(),
  sampleMessageBody: z.string().trim().max(1000).optional(),
});

export const dryRunRuleResponseSchema = z.object({
  ruleId: z.string().uuid(),
  ruleName: z.string(),
  trigger: z.string(),
  isEnabled: z.boolean(),
  leadId: z.string().uuid(),
  leadName: z.string(),
  wouldMatch: z.boolean(),
  matchedKeywords: z.array(z.string()),
  checks: z.array(
    z.object({
      key: z.string(),
      passed: z.boolean(),
      detail: z.string(),
    }),
  ),
  plannedSteps: z.array(
    z.object({
      action: z.record(z.string(), z.unknown()),
      status: z.string(),
      detail: z.string(),
    }),
  ),
  simulatedAt: z.string(),
});

export const listAutomationRunsQuerySchema = z.object({
  ruleId: z.string().uuid().optional(),
  status: z.enum(["success", "skipped", "failed"]).optional(),
  trigger: z.enum(AUTOMATION_TRIGGERS).optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const automationRunItemSchema = z.object({
  id: z.string().uuid(),
  ruleId: z.string().uuid(),
  ruleName: z.string(),
  trigger: z.string(),
  leadId: z.string().uuid().nullable(),
  leadName: z.string().nullable(),
  status: z.enum(["success", "skipped", "failed"]),
  outcome: z.string(),
  inputs: z.record(z.string(), z.unknown()).nullable(),
  decisions: z.record(z.string(), z.unknown()).nullable(),
  executedAt: z.string(),
});

export const listAutomationRunsResponseSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  statusCounts: z.object({
    success: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
  }),
  items: z.array(automationRunItemSchema),
});

export const scheduledJobItemSchema = z.object({
  id: z.string().uuid(),
  jobType: z.string(),
  idempotencyKey: z.string(),
  status: z.enum(["pending", "processing", "completed", "failed"]),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  runAt: z.string(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const slaSettingsSchema = z.object({
  slaMinutes: z.number().int().min(1).max(1440),
  workingHours: z.object({
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  }),
});

export const runTickRequestBodySchema = z.object({
  mode: z.enum(["demo_poll", "manual"]).default("manual"),
});

export const runTickResponseSchema = z.object({
  ok: z.boolean(),
  skippedByThrottle: z.boolean(),
  tickAt: z.string(),
  source: z.enum(["cron", "demo_poll", "manual"]),
  dueJobsProcessed: z.number().int(),
  holdsReleased: z.number().int(),
  slaBreachesAlerted: z.number().int(),
  followUpJobsExecuted: z.number().int(),
  overdueTasksAlerted: z.number().int(),
  visitRemindersSent: z.number().int(),
  expiredIntegrationEventsPurged: z.number().int(),
});
