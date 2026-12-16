import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  consentRecords,
  contactIdentities,
  contacts,
  creatives,
  leadEvents,
  leads,
  notifications,
  users,
} from "../../db/schema/index.js";
import { findDuplicateCandidates } from "../../modules/leads/dedupe.js";
import { normalizePhoneE164 } from "../../modules/leads/phone.js";
import { computeRuleBasedLeadScore } from "../../modules/leads/scoring.js";
import { safeTriggerAutomations } from "../../automation/index.js";

export interface NormalizedWebhookLeadInput {
  provider: "meta_leads" | "linkedin_leads";
  source: "meta" | "linkedin";
  sourceDetail: string;
  consentChannel: string;
  noticeVersion: string;
  noticeText: string;
  externalLeadId: string;
  formId: string;
  externalCampaignId: string | null;
  externalAdsetId: string | null;
  externalAdId: string | null;
  fullName: string;
  rawPhone: string;
  email: string | null;
  city: string | null;
  locality: string | null;
  preferredLanguage: "en" | "kn" | "hi";
  budgetInr: number | null;
  isSimulated: boolean;
}

export interface IngestWebhookLeadResult {
  leadId: string;
  deduplicated: boolean;
  campaignMatched: boolean;
}

export async function ingestWebhookLead(
  orgId: string,
  input: NormalizedWebhookLeadInput,
): Promise<IngestWebhookLeadResult> {
  const db = getDb();
  const phoneE164 = normalizePhoneE164(input.rawPhone);
  if (!phoneE164) {
    throw new Error("Webhook lead payload contained an invalid phone number");
  }
  const cleanEmail = input.email ? input.email.trim().toLowerCase() : null;
  const now = new Date();

  // Map external campaign & creative IDs within org (leaving null cleanly if unmatched)
  let matchedCampaignId: string | null = null;
  let matchedProjectId: string | null = null;
  let matchedUtmCampaign: string | null = null;
  if (input.externalCampaignId) {
    const [camp] = await db
      .select()
      .from(campaigns)
      .where(
        and(
          eq(campaigns.orgId, orgId),
          eq(campaigns.externalCampaignId, input.externalCampaignId),
        ),
      )
      .limit(1);
    if (camp) {
      matchedCampaignId = camp.id;
      matchedProjectId = camp.projectId;
      matchedUtmCampaign = camp.utmKey;
    }
  }

  let matchedCreativeId: string | null = null;
  if (input.externalAdId) {
    const [cr] = await db
      .select()
      .from(creatives)
      .where(
        and(
          eq(creatives.orgId, orgId),
          eq(creatives.externalAdId, input.externalAdId),
        ),
      )
      .limit(1);
    if (cr) {
      matchedCreativeId = cr.id;
    }
  }

  // 1. Check exact identity match by meta_lead_id / linkedin_lead_id
  const idMatchRows = await db
    .select({
      contactId: contactIdentities.contactId,
      leadId: leads.id,
      ownerId: leads.ownerId,
    })
    .from(contactIdentities)
    .innerJoin(leads, eq(leads.contactId, contactIdentities.contactId))
    .where(
      and(
        eq(contactIdentities.orgId, orgId),
        input.provider === "meta_leads"
          ? eq(contactIdentities.metaLeadId, input.externalLeadId)
          : eq(contactIdentities.linkedinLeadId, input.externalLeadId),
      ),
    )
    .limit(1);

  let existingLeadId: string | null = idMatchRows[0]?.leadId ?? null;
  let existingContactId: string | null = idMatchRows[0]?.contactId ?? null;
  let existingOwnerId: string | null = idMatchRows[0]?.ownerId ?? null;

  // 2. Fall back to normalized phone / email dedupe
  if (!existingLeadId) {
    const candidates = await findDuplicateCandidates({
      db,
      orgId,
      fullName: input.fullName,
      locality: input.locality,
      phoneE164,
      email: cleanEmail,
    });
    const exact = candidates.find(
      (c) => c.matchType === "exact_phone" || c.matchType === "exact_email",
    );
    if (exact) {
      existingLeadId = exact.leadId;
      existingContactId = exact.contactId;
      existingOwnerId = exact.ownerId;
    }
  }

  const evidenceSummary = `${input.noticeText} [form_id=${input.formId}, external_lead_id=${input.externalLeadId}]`;

  const resolvedLeadId = await db.transaction(async (tx) => {
    if (existingLeadId && existingContactId) {
      // Idempotent merge/re-enquiry: never overwrite stage or owner
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, existingLeadId));

      // Attach external lead identity if merged via phone
      await tx.insert(contactIdentities).values({
        orgId,
        contactId: existingContactId,
        phoneE164,
        metaLeadId:
          input.provider === "meta_leads" ? input.externalLeadId : null,
        linkedinLeadId:
          input.provider === "linkedin_leads" ? input.externalLeadId : null,
      });

      await tx.insert(leadEvents).values({
        orgId,
        leadId: existingLeadId,
        eventType: "re_enquired",
        summary: `Re-enquired via ${input.sourceDetail}`,
        metadata: {
          provider: input.provider,
          sourceDetail: input.sourceDetail,
          formId: input.formId,
          externalLeadId: input.externalLeadId,
          externalCampaignId: input.externalCampaignId,
          externalAdsetId: input.externalAdsetId,
          externalAdId: input.externalAdId,
        },
      });

      await tx.insert(consentRecords).values({
        orgId,
        contactId: existingContactId,
        leadId: existingLeadId,
        source: input.source,
        channel: input.consentChannel,
        purpose: "enquiry_contact",
        status: "granted",
        noticeVersion: input.noticeVersion,
        noticeText: evidenceSummary,
      });

      if (existingOwnerId) {
        await tx.insert(notifications).values({
          orgId,
          userId: existingOwnerId,
          type: "lead_re_enquired",
          title: `Re-enquiry via ${input.sourceDetail}`,
          body: `Lead submitted another form (${input.formId}).`,
          linkUrl: `/leads/${existingLeadId}`,
        });
      } else {
        const mgrs = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.orgId, orgId),
              eq(users.isActive, true),
              inArray(users.role, ["owner_admin", "manager"]),
            ),
          );
        if (mgrs.length > 0) {
          await tx.insert(notifications).values(
            mgrs.map((m) => ({
              orgId,
              userId: m.id,
              type: "lead_re_enquired",
              title: `Re-enquiry via ${input.sourceDetail}`,
              body: `Unassigned lead submitted form ${input.formId}.`,
              linkUrl: `/leads/${existingLeadId}`,
            })),
          );
        }
      }

      return existingLeadId;
    }

    const scoreResult = computeRuleBasedLeadScore({
      budgetMinInr: input.budgetInr,
      budgetMaxInr: input.budgetInr,
      source: input.source,
      stage: "new",
      createdAt: now,
      tags: matchedCampaignId ? [input.source, "webhook"] : [input.source],
    });

    const [contact] = await tx
      .insert(contacts)
      .values({
        orgId,
        fullName: input.fullName,
        primaryPhoneE164: phoneE164,
        email: cleanEmail,
        city: input.city,
        locality: input.locality,
        preferredLanguage: input.preferredLanguage,
        isDemoSeed: input.isSimulated,
      })
      .returning();

    await tx.insert(contactIdentities).values({
      orgId,
      contactId: contact!.id,
      phoneE164,
      waId: phoneE164.replace("+", ""),
      metaLeadId: input.provider === "meta_leads" ? input.externalLeadId : null,
      linkedinLeadId:
        input.provider === "linkedin_leads" ? input.externalLeadId : null,
    });

    const [createdLead] = await tx
      .insert(leads)
      .values({
        orgId,
        contactId: contact!.id,
        projectId: matchedProjectId,
        ownerId: null,
        campaignId: matchedCampaignId,
        creativeId: matchedCreativeId,
        fullName: input.fullName,
        budgetMinInr: input.budgetInr !== null ? String(input.budgetInr) : null,
        budgetMaxInr: input.budgetInr !== null ? String(input.budgetInr) : null,
        preferredLanguage: input.preferredLanguage,
        locality: input.locality,
        buyerType: input.source === "linkedin" ? "nri" : "end_user",
        stage: "new",
        status: "active",
        source: input.source,
        adSet: input.externalAdsetId,
        utmSource: input.source,
        utmMedium: "paid_social",
        utmCampaign: matchedUtmCampaign ?? input.externalCampaignId,
        utmContent: input.externalAdId,
        tags: [input.sourceDetail],
        score: scoreResult.score,
        scoreBand: scoreResult.band,
        scoreReasons: scoreResult.reasons,
        lastActivityAt: now,
        isDemoSeed: input.isSimulated,
      })
      .returning();

    // Never create a marketing_updates consent row from a lead form; enquiry_contact only.
    await tx.insert(consentRecords).values({
      orgId,
      contactId: contact!.id,
      leadId: createdLead!.id,
      source: input.source,
      channel: input.consentChannel,
      purpose: "enquiry_contact",
      status: "granted",
      noticeVersion: input.noticeVersion,
      noticeText: evidenceSummary,
    });

    await tx.insert(leadEvents).values({
      orgId,
      leadId: createdLead!.id,
      eventType: "created",
      summary: `Captured from ${input.sourceDetail}`,
      metadata: {
        provider: input.provider,
        sourceDetail: input.sourceDetail,
        formId: input.formId,
        externalLeadId: input.externalLeadId,
        externalCampaignId: input.externalCampaignId,
        externalAdsetId: input.externalAdsetId,
        externalAdId: input.externalAdId,
        campaignMatched: Boolean(matchedCampaignId),
      },
    });

    const managers = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.orgId, orgId),
          eq(users.isActive, true),
          inArray(users.role, ["owner_admin", "manager"]),
        ),
      );
    if (managers.length > 0) {
      await tx.insert(notifications).values(
        managers.map((m) => ({
          orgId,
          userId: m.id,
          type: "new_webhook_lead",
          title: `New ${input.sourceDetail} lead`,
          body: `Lead ingested from ${input.sourceDetail} (${input.formId}).`,
          linkUrl: `/leads/${createdLead!.id}`,
        })),
      );
    }

    return createdLead!.id;
  });

  if (!existingLeadId) {
    await safeTriggerAutomations({
      orgId,
      trigger: "lead_created",
      leadId: resolvedLeadId,
    });
  }

  return {
    leadId: resolvedLeadId,
    deduplicated: Boolean(existingLeadId),
    campaignMatched: Boolean(matchedCampaignId),
  };
}
