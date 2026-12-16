import { z } from "zod";

export const cronTickResponseSchema = z.object({
  ok: z.boolean(),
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
