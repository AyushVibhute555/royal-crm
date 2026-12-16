import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import { simulatedMetaLeads } from "../../db/schema/index.js";
import { ingestWebhookLead } from "../shared/ingest-lead.js";

const metaLeadgenValueSchema = z.object({
  leadgen_id: z
    .string()
    .trim()
    .regex(/^\d{15,17}$/, "Meta leadgen_id must be a 15 to 17 digit ID"),
  form_id: z.string().trim().min(1).default("META-FORM-SIM-01"),
  page_id: z.string().trim().optional(),
  ad_id: z.string().trim().optional().nullable(),
  adgroup_id: z.string().trim().optional().nullable(),
  campaign_id: z.string().trim().optional().nullable(),
  created_time: z.number().optional(),
});

const metaWebhookEnvelopeSchema = z.object({
  object: z.string().default("page"),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        time: z.number().optional(),
        changes: z
          .array(
            z.object({
              field: z.string(),
              value: metaLeadgenValueSchema,
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export type MetaLeadgenChange = z.infer<typeof metaLeadgenValueSchema>;

export function extractMetaLeadgenItems(payload: unknown): MetaLeadgenChange[] {
  const parsed = metaWebhookEnvelopeSchema.safeParse(payload);
  if (parsed.success) {
    return parsed.data.entry.flatMap((e) =>
      e.changes
        .filter((c) => c.field === "leadgen")
        .map((c) => c.value),
    );
  }
  const direct = metaLeadgenValueSchema.safeParse(payload);
  if (direct.success) {
    return [direct.data];
  }
  throw new Error("Invalid Meta Lead Ads webhook payload structure");
}

function parseBudgetNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  const num = Number(digits);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export const metaLeadsAdapter = {
  mode() {
    // Live Meta Graph API retrieval is out of scope in M4b; refuse to claim Live.
    return "simulated" as const;
  },

  async fetchLead(orgId: string, leadgenId: string) {
    const env = getEnv();
    if (!env.DEMO_MODE) {
      throw new Error(
        "Simulated Meta Lead Ads fetchLead() is disabled when DEMO_MODE=false (live Graph API calls are out of scope in M4b).",
      );
    }

    const db = getDb();
    const [row] = await db
      .select()
      .from(simulatedMetaLeads)
      .where(
        and(
          eq(simulatedMetaLeads.orgId, orgId),
          eq(simulatedMetaLeads.leadgenId, leadgenId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new Error(
        `Simulated Meta Graph fetchLead failed: leadgen_id ${leadgenId} was not found`,
      );
    }

    return row;
  },

  async processEvent(orgId: string, payload: unknown) {
    const changes = extractMetaLeadgenItems(payload);
    if (changes.length === 0) {
      throw new Error("Meta Lead Ads webhook had no leadgen changes");
    }

    const results = [];
    for (const ch of changes) {
      const fetched = await this.fetchLead(orgId, ch.leadgen_id);
      const ingested = await ingestWebhookLead(orgId, {
        provider: "meta_leads",
        source: "meta",
        sourceDetail: "Meta Lead Ad (Simulated)",
        consentChannel: "meta_lead_form",
        noticeVersion: "meta-lead-form-sim-v1",
        noticeText: "Meta lead form (simulated)",
        externalLeadId: fetched.leadgenId,
        formId: fetched.formId || ch.form_id,
        externalCampaignId: fetched.campaignExtId ?? ch.campaign_id ?? null,
        externalAdsetId: fetched.adsetExtId ?? ch.adgroup_id ?? null,
        externalAdId: fetched.adExtId ?? ch.ad_id ?? null,
        fullName: fetched.fullName,
        rawPhone: fetched.phone,
        email: fetched.email,
        city: fetched.city,
        locality: fetched.locality,
        preferredLanguage: fetched.preferredLanguage,
        budgetInr: parseBudgetNumber(fetched.budgetText),
        isSimulated: true,
      });
      results.push({ leadgenId: fetched.leadgenId, ...ingested });
    }

    return results;
  },
};
