import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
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
});
