import { z } from "zod";
import { userRoleSchema } from "../auth/schemas.js";
import {
  leadSourceSchema,
  leadStageSchema,
  serializedLeadSchema,
} from "../leads/schemas.js";

export const pipelineQuerySchema = z.object({
  q: z.string().trim().optional(),
  source: leadSourceSchema.optional(),
  campaignId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  ownerId: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  stage: leadStageSchema.optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const pipelineCardSchema = serializedLeadSchema.extend({
  slaWarning: z.boolean(),
});

export const pipelineColumnSchema = z.object({
  stage: leadStageSchema,
  label: z.string(),
  totalCount: z.number(),
  totalValueInr: z.number(),
  hasMore: z.boolean(),
  items: z.array(pipelineCardSchema),
});

export const pipelineResponseSchema = z.object({
  role: userRoleSchema,
  scope: z.enum(["all", "owner_only"]),
  columns: z.array(pipelineColumnSchema),
});
