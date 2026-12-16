import { z } from "zod";

export const AUTOMATION_TRIGGERS = [
  "lead_created",
  "stage_changed",
  "message_received",
  "no_activity_for",
  "visit_in",
  "hold_expiring",
  "task_overdue",
] as const;

export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export const ASSIGN_STRATEGIES = [
  "round_robin",
  "by_project",
  "by_language",
  "by_language_and_round_robin",
  "least_loaded",
] as const;

export type AssignStrategy = (typeof ASSIGN_STRATEGIES)[number];

export const automationConditionsSchema = z
  .object({
    source: z.string().trim().max(40).optional(),
    sources: z.array(z.string().trim().max(40)).max(10).optional(),
    projectId: z.string().uuid().optional(),
    preferredLanguage: z.enum(["en", "kn", "hi"]).optional(),
    locality: z.string().trim().max(120).optional(),
    budgetMinInr: z.number().nonnegative().optional(),
    stage: z.string().trim().max(40).optional(),
    tagsAny: z.array(z.string().trim().max(40)).max(10).optional(),
    unassignedOnly: z.boolean().optional(),
    workingHoursOnly: z.boolean().optional(),
    minutes: z.number().int().positive().max(10_080).optional(),
    days: z.array(z.number().int().min(1).max(90)).max(10).optional(),
    hoursBefore: z.array(z.number().int().min(1).max(168)).max(10).optional(),
    maxHours: z.number().int().min(1).max(168).optional(),
    keywords: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
  })
  .passthrough();

export type AutomationConditions = z.infer<typeof automationConditionsSchema>;

export const automationActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("send_template"),
    templateKey: z.string().trim().min(1).max(80).default("welcome_by_language"),
  }),
  z.object({
    type: z.literal("assign"),
    strategy: z.enum(ASSIGN_STRATEGIES).default("round_robin"),
  }),
  z.object({
    type: z.literal("create_task"),
    title: z.string().trim().min(2).max(160),
    taskType: z
      .enum(["call", "whatsapp", "visit_prep", "document", "follow_up"])
      .default("follow_up"),
    dueMinutes: z.number().int().min(5).max(43_200).default(1440),
  }),
  z.object({
    type: z.literal("change_stage"),
    stage: z.enum([
      "new",
      "contacted",
      "qualified",
      "visit_scheduled",
      "visited",
      "negotiation",
    ]),
  }),
  z.object({
    type: z.literal("add_tag"),
    tag: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal("notify"),
    target: z
      .enum(["owner", "manager", "owner_and_manager", "assigned_user"])
      .default("owner_and_manager"),
    title: z.string().trim().max(140).optional(),
    body: z.string().trim().max(300).optional(),
  }),
  z.object({
    type: z.literal("release_hold"),
  }),
  z.object({
    type: z.literal("wait"),
    minutes: z.number().int().min(1).max(10_080).default(60),
  }),
]);

export type AutomationAction = z.infer<typeof automationActionSchema>;

export interface WorkingHoursSetting {
  start: string;
  end: string;
  days: number[];
}

export interface ConditionCheckResult {
  key: string;
  passed: boolean;
  detail: string;
}

export interface ConditionEvaluationOutput {
  matched: boolean;
  matchedKeywords: string[];
  checks: ConditionCheckResult[];
}
