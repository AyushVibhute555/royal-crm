import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCreateAutomationRule,
  handleDeleteAutomationRule,
  handleDryRunRule,
  handleGetSlaSettings,
  handleListAutomationRules,
  handleListAutomationRuns,
  handleListScheduledJobs,
  handleRunAutomationTick,
  handleUpdateAutomationRule,
  handleUpdateSlaSettings,
} from "./controller.js";
import {
  automationRuleItemSchema,
  createAutomationRuleBodySchema,
  dryRunRuleBodySchema,
  dryRunRuleResponseSchema,
  listAutomationRunsQuerySchema,
  listAutomationRunsResponseSchema,
  ruleIdParamsSchema,
  runTickRequestBodySchema,
  runTickResponseSchema,
  scheduledJobItemSchema,
  slaSettingsSchema,
  updateAutomationRuleBodySchema,
} from "./schemas.js";

export async function registerAutomationsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/automations/rules",
    {
      schema: {
        tags: ["Automations"],
        summary: "List automation rules (Owner & Manager only)",
        response: { 200: z.object({ items: z.array(automationRuleItemSchema) }) },
      },
    },
    handleListAutomationRules,
  );

  typed.post(
    "/api/automations/rules",
    {
      schema: {
        tags: ["Automations"],
        summary: "Create rule-based automation (Owner & Manager only, audited)",
        body: createAutomationRuleBodySchema,
        response: { 201: automationRuleItemSchema },
      },
    },
    handleCreateAutomationRule,
  );

  typed.patch(
    "/api/automations/rules/:id",
    {
      schema: {
        tags: ["Automations"],
        summary: "Update or toggle automation rule (Owner & Manager only, audited)",
        params: ruleIdParamsSchema,
        body: updateAutomationRuleBodySchema,
        response: { 200: automationRuleItemSchema },
      },
    },
    handleUpdateAutomationRule,
  );

  typed.delete(
    "/api/automations/rules/:id",
    {
      schema: {
        tags: ["Automations"],
        summary: "Delete automation rule (Owner & Manager only, audited)",
        params: ruleIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleDeleteAutomationRule,
  );

  typed.post(
    "/api/automations/rules/:id/dry-run",
    {
      schema: {
        tags: ["Automations"],
        summary: "Dry-run test an automation rule on a target lead (zero mutations)",
        params: ruleIdParamsSchema,
        body: dryRunRuleBodySchema,
        response: { 200: dryRunRuleResponseSchema },
      },
    },
    handleDryRunRule,
  );

  typed.get(
    "/api/automations/runs",
    {
      schema: {
        tags: ["Automations"],
        summary: "Filterable automation execution log with inputs & decision trace",
        querystring: listAutomationRunsQuerySchema,
        response: { 200: listAutomationRunsResponseSchema },
      },
    },
    handleListAutomationRuns,
  );

  typed.get(
    "/api/automations/jobs",
    {
      schema: {
        tags: ["Automations"],
        summary: "Inspect pending & recent scheduled jobs queue",
        response: { 200: z.object({ items: z.array(scheduledJobItemSchema) }) },
      },
    },
    handleListScheduledJobs,
  );

  typed.get(
    "/api/automations/sla-settings",
    {
      schema: {
        tags: ["Automations"],
        summary: "Get org untouched-lead SLA minutes and IST working hours",
        response: { 200: slaSettingsSchema },
      },
    },
    handleGetSlaSettings,
  );

  typed.put(
    "/api/automations/sla-settings",
    {
      schema: {
        tags: ["Automations"],
        summary: "Update org untouched-lead SLA & IST working hours (audited)",
        body: slaSettingsSchema,
        response: { 200: slaSettingsSchema },
      },
    },
    handleUpdateSlaSettings,
  );

  typed.post(
    "/api/automations/tick",
    {
      schema: {
        tags: ["Automations"],
        summary:
          "Run scheduler tick manually (Owner/Manager) or via DEMO_MODE 10s throttled poll",
        body: runTickRequestBodySchema,
        response: { 200: runTickResponseSchema },
      },
    },
    handleRunAutomationTick,
  );
}
