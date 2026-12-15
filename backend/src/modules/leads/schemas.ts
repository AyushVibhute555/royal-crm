import { z } from "zod";
import { userRoleSchema } from "../auth/schemas.js";

export const listLeadsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const serializedContactSchema = z.object({
  id: z.string(),
  fullName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  maskedPhone: z.string().nullable(),
  maskedEmail: z.string().nullable(),
  canReveal: z.boolean(),
  city: z.string().nullable(),
  locality: z.string().nullable(),
  preferredLanguage: z.string().nullable(),
});

export const serializedLeadSchema = z.object({
  id: z.string(),
  fullName: z.string().nullable(),
  stage: z.string(),
  status: z.string(),
  source: z.string(),
  locality: z.string().nullable(),
  preferredLanguage: z.string(),
  buyerType: z.string(),
  score: z.number(),
  scoreBand: z.string(),
  ownerId: z.string().nullable(),
  projectId: z.string().nullable(),
  createdAt: z.string(),
  contact: serializedContactSchema,
});

export const listLeadsResponseSchema = z.object({
  role: userRoleSchema,
  scope: z.enum(["all", "owner_only"]),
  items: z.array(serializedLeadSchema),
});
