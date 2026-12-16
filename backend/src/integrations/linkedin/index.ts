import { z } from "zod";
import { getEnv } from "../../config/env.js";
import { ingestWebhookLead } from "../shared/ingest-lead.js";

const linkedinLeadPayloadSchema = z.object({
  leadgenResponseId: z.string().trim().min(4).max(120),
  formId: z.string().trim().min(1).max(120).default("LI-FORM-SIM-01"),
  campaignId: z.string().trim().max(120).optional().nullable(),
  creativeId: z.string().trim().max(120).optional().nullable(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(24),
  email: z.string().trim().email().max(160).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  locality: z.string().trim().max(120).optional().nullable(),
  preferredLanguage: z.enum(["en", "kn", "hi"]).default("en"),
  budgetInr: z.number().int().positive().optional().nullable(),
});

export type LinkedinWebhookPayload = z.infer<typeof linkedinLeadPayloadSchema>;

export const linkedinLeadsAdapter = {
  mode() {
    // Real LinkedIn Lead Gen Forms access requires a separate approved LinkedIn app & verified page.
    return "simulated" as const;
  },

  extractEventKey(payload: unknown): string {
    const parsed = linkedinLeadPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      throw new Error("Invalid LinkedIn Lead Gen webhook payload");
    }
    return parsed.data.leadgenResponseId;
  },

  async processEvent(orgId: string, payload: unknown) {
    const env = getEnv();
    if (!env.DEMO_MODE) {
      throw new Error(
        "Simulated LinkedIn Lead Gen adapter is disabled when DEMO_MODE=false (live LinkedIn integration is out of scope).",
      );
    }
    const parsed = linkedinLeadPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      throw new Error("Invalid LinkedIn Lead Gen webhook payload structure");
    }
    const d = parsed.data;
    const res = await ingestWebhookLead(orgId, {
      provider: "linkedin_leads",
      source: "linkedin",
      sourceDetail: "LinkedIn Lead Gen Form (Simulated)",
      consentChannel: "linkedin_lead_gen",
      noticeVersion: "linkedin-lead-form-sim-v1",
      noticeText: "LinkedIn Lead Gen Form (simulated)",
      externalLeadId: d.leadgenResponseId,
      formId: d.formId,
      externalCampaignId: d.campaignId ?? null,
      externalAdsetId: null,
      externalAdId: d.creativeId ?? null,
      fullName: d.fullName,
      rawPhone: d.phone,
      email: d.email ?? null,
      city: d.city ?? null,
      locality: d.locality ?? null,
      preferredLanguage: d.preferredLanguage,
      budgetInr: d.budgetInr ?? null,
      isSimulated: true,
    });
    return { leadgenResponseId: d.leadgenResponseId, ...res };
  },
};
