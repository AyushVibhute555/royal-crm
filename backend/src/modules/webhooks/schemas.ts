import { z } from "zod";

export const whatsappVerifyQuerySchema = z.object({
  "hub.mode": z.string().optional(),
  "hub.verify_token": z.string().optional(),
  "hub.challenge": z.string().optional(),
});

export const metaLeadsVerifyQuerySchema = z.object({
  "hub.mode": z.string().optional(),
  "hub.verify_token": z.string().optional(),
  "hub.challenge": z.string().optional(),
});

export const webhookAckSchema = z.object({
  ok: z.boolean(),
  mode: z.enum(["live", "simulated", "not_connected"]),
  received: z.boolean(),
  status: z
    .enum(["processed", "duplicate", "failed", "ignored"])
    .optional(),
  eventId: z.string().uuid().optional(),
});
