import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
});

export const readyResponseSchema = z.object({
  status: z.enum(["ok", "error"]),
  database: z.enum(["connected", "unreachable"]),
});

export const publicConfigResponseSchema = z.object({
  demoMode: z.boolean(),
  demoTimeScale: z.number(),
  whatsappMode: z.enum(["simulated", "live"]),
  metaCapiMode: z.enum(["simulated", "live"]),
  metaGraphVersion: z.string(),
});
