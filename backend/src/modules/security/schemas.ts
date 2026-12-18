import { z } from "zod";
import { safeFreeTextReason } from "../governance/pii.js";

export const securityPolicySchema = z.object({
  maskContactsForAgents: z.boolean(),
  dailyRevealLimit: z.number().int().min(1).max(500),
  exportRowCap: z.number().int().min(1).max(5000),
  requireExportReason: z.boolean(),
  sessionIdleTimeoutMinutes: z.number().int().min(5).max(43200),
});

export const securityPolicyPatchSchema = z.object({
  maskContactsForAgents: z.boolean().optional(),
  dailyRevealLimit: z.number().int().min(1).max(500).optional(),
  exportRowCap: z.number().int().min(1).max(5000).optional(),
  requireExportReason: z.boolean().optional(),
  sessionIdleTimeoutMinutes: z.number().int().min(5).max(43200).optional(),
  confirmation: z.string().trim().max(80).optional(),
});

export const revokeSessionParamsSchema = z.object({ sessionId: z.string().min(1) });
export const revokeUserParamsSchema = z.object({ userId: z.string().min(1) });

export const revokeConsentParamsSchema = z.object({ id: z.string().uuid() });
export const revokeConsentBodySchema = z.object({
  status: z.literal("revoked"),
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
});

export const offboardAgentBodySchema = z.object({
  agentUserId: z.string().min(1),
  replacementUserId: z.string().min(1).nullable(),
  deactivate: z.boolean().default(true),
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
});

export const anonymiseLeadParamsSchema = z.object({ leadId: z.string().uuid() });
export const anonymiseLeadBodySchema = z.object({
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
  confirmation: z.string().trim().min(3).max(80),
});

export const consentLedgerQuerySchema = z.object({
  purpose: z.enum(["enquiry_contact", "marketing_updates"]).optional(),
  status: z.enum(["granted", "revoked", "legacy_unverified"]).optional(),
  channel: z.string().trim().max(40).optional(),
  source: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
