import { z } from "zod";

export const userRoleSchema = z.enum([
  "owner_admin",
  "manager",
  "agent",
  "marketing",
]);

export const sessionResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    orgId: z.string().nullable(),
    role: userRoleSchema,
    preferredUnit: z.string(),
    isActive: z.boolean(),
  }),
  session: z.object({
    id: z.string(),
    expiresAt: z.string(),
  }),
});

export const roleSwitchBodySchema = z.object({
  role: userRoleSchema,
});

export const roleSwitchResponseSchema = z.object({
  ok: z.boolean(),
  user: z.object({
    name: z.string(),
    email: z.string(),
    role: userRoleSchema,
  }),
});
