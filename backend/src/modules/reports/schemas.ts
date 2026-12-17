import { z } from "zod";

export const reportPresetSchema = z.enum([
  "marketing_roi",
  "funnel",
  "agent_performance",
  "response_times",
  "lost_reasons",
  "source_quality",
  "plot_velocity",
  "locality_demand",
]);

export const reportQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  projectId: z.string().optional(),
  campaignId: z.string().optional(),
  source: z.string().optional(),
  ownerId: z.string().optional(),
});

export const reportResponseSchema = z.object({
  preset: reportPresetSchema,
  title: z.string(),
  columns: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))),
  sampleData: z.boolean(),
});

export const savedReportSchema = z.object({
  id: z.string(),
  name: z.string(),
  filtersJson: z.record(z.string(), z.unknown()),
  isShared: z.boolean(),
  createdAt: z.string(),
});

export const savedReportListSchema = z.object({ items: z.array(savedReportSchema) });
export const createSavedReportSchema = z.object({
  name: z.string().min(1).max(80),
  filtersJson: z.record(z.string(), z.unknown()).default({}),
  isShared: z.boolean().default(false),
});

export const reportExportSchema = z.object({
  preset: reportPresetSchema,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
