import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  actorId: z.string().optional(),
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(80).optional(),
  targetId: z.string().trim().max(200).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const auditLogItemSchema = z.object({
  id: z.string(),
  action: z.string(),
  actorRole: z.string().nullable(),
  actorName: z.string().nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});

export const listAuditLogsResponseSchema = z.object({
  items: z.array(auditLogItemSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  appendOnly: z.boolean(),
});
