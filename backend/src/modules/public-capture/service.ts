import { and, count, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import { safeTriggerAutomations } from "../../automation/index.js";
import {
  campaigns,
  consentRecords,
  contactIdentities,
  contacts,
  creatives,
  landingPages,
  leadEvents,
  leads,
  notifications,
  organizations,
  projects,
  publicSubmissionRateLimits,
  users,
} from "../../db/schema/index.js";
import { AuthorizationError } from "../../middleware/authz.js";
import { findDuplicateCandidates } from "../leads/dedupe.js";
import { normalizePhoneE164 } from "../leads/phone.js";
import { computeRuleBasedLeadScore } from "../leads/scoring.js";
import {
  buildProjectReraLine,
  DEFAULT_CONSENT_NOTICE,
  computeNoticeHash,
  getPublicSettingsForOrg,
} from "../landing-pages/service.js";
import { landingPageContentSchema } from "../landing-pages/content-schema.js";
import {
  createFormToken,
  hmacIp,
  hmacPhone,
  isKnownCrawlerUserAgent,
  MIN_SUBMIT_DELAY_MS,
  sanitizeVisitorText,
  verifyFormToken,
} from "./crypto.js";
import type { publicSubmitBodySchema } from "./schemas.js";

const PHONE_RATE_LIMIT_MAX = 3;
const PHONE_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function makeCodedError(statusCode: number, code: string, message: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function findPublishedPageRowBySlug(slug: string) {
  const db = getDb();
  const [row] = await db
    .select({
      lp: landingPages,
      project: projects,
      campaignUtmKey: campaigns.utmKey,
    })
    .from(landingPages)
    .leftJoin(projects, eq(landingPages.projectId, projects.id))
    .leftJoin(campaigns, eq(landingPages.campaignId, campaigns.id))
    .where(and(eq(landingPages.slug, slug), eq(landingPages.isPublished, true)))
    .limit(1);

  if (
    !row ||
    !row.lp.isPublished ||
    !row.lp.publishedContentJson ||
    !row.lp.publishedTitle
  ) {
    throw new AuthorizationError("Landing page not found", 404);
  }
  return row;
}

export async function getPublishedLandingPageService(slug: string) {
  const row = await findPublishedPageRowBySlug(slug);
  const publicCfg = await getPublicSettingsForOrg(row.lp.orgId);

  return {
    id: row.lp.id,
    slug: row.lp.slug,
    title: row.lp.publishedTitle!,
    template: row.lp.template,
    defaultLanguage: row.lp.language,
    isPublished: true,
    isPreview: false,
    project: row.project
      ? {
          id: row.project.id,
          name: row.project.name,
          city: row.project.city,
          locality: row.project.locality,
          reraStatus: row.project.reraStatus,
          reraNumber: row.project.reraNumber,
          reraLine: buildProjectReraLine(row.project),
        }
      : null,
    campaignUtmKey: row.campaignUtmKey,
    content: landingPageContentSchema.parse(row.lp.publishedContentJson),
    whatsappNumber: publicCfg.publicWhatsappNumber,
    consentNotice: publicCfg.consentNotice,
  };
}

export async function issuePublicFormTokenService(slug: string) {
  await findPublishedPageRowBySlug(slug);
  const issued = createFormToken({ slug });
  return {
    token: issued.token,
    expiresAt: issued.expiresAt,
    minSubmitDelayMs: MIN_SUBMIT_DELAY_MS,
  };
}

export async function trackPublicViewService(
  slug: string,
  userAgent: string | undefined,
) {
  if (isKnownCrawlerUserAgent(userAgent)) {
    return { counted: false };
  }
  const row = await findPublishedPageRowBySlug(slug);
  const db = getDb();
  await db
    .update(landingPages)
    .set({
      viewsCount: sql`${landingPages.viewsCount} + 1`,
    })
    .where(eq(landingPages.id, row.lp.id));

  return { counted: true };
}

export async function submitPublicEnquiryService(params: {
  slug: string;
  body: z.infer<typeof publicSubmitBodySchema>;
  clientIp: string;
  userAgent: string | undefined;
}) {
  const { slug, body, clientIp, userAgent } = params;
  const row = await findPublishedPageRowBySlug(slug);
  const genericSuccess = {
    ok: true as const,
    message:
      "Thank you. Our property advisor will reach out to you shortly.",
    redirectTo: `/lp/${row.lp.slug}/thanks`,
  };

  // Honeypot field: bots fill hidden website field; accept silently & create nothing.
  if (body.website && body.website.trim().length > 0) {
    return genericSuccess;
  }

  const tokenResult = verifyFormToken({
    token: body.formToken,
    expectedSlug: slug,
  });
  if (!tokenResult.ok) {
    throw makeCodedError(
      tokenResult.code === "FORM_TOKEN_EXPIRED" ? 401 : 400,
      tokenResult.code,
      tokenResult.message,
    );
  }

  if (!body.consentEnquiry) {
    throw makeCodedError(
      400,
      "CONSENT_REQUIRED",
      "Consent is required before submitting your enquiry.",
    );
  }

  const phoneE164 = normalizePhoneE164(body.phone);
  if (!phoneE164) {
    throw makeCodedError(
      400,
      "INVALID_PHONE",
      "Please enter a valid 10-digit Indian mobile number or international number with + country code.",
    );
  }

  const cleanName = sanitizeVisitorText(body.fullName, 120);
  if (!cleanName || cleanName.length < 2) {
    throw makeCodedError(400, "INVALID_NAME", "Please enter your full name.");
  }

  const cleanEmail = body.email
    ? sanitizeVisitorText(body.email.toLowerCase(), 160)
    : null;
  const cleanCity = sanitizeVisitorText(body.city, 100);
  const cleanLocality =
    sanitizeVisitorText(body.locality, 120) ?? row.project?.locality ?? null;
  const cleanNote = sanitizeVisitorText(body.note, 500);
  const utmSource = sanitizeVisitorText(body.utmSource, 120);
  const utmMedium = sanitizeVisitorText(body.utmMedium, 120);
  const utmCampaign = sanitizeVisitorText(body.utmCampaign, 120);
  const utmContent = sanitizeVisitorText(body.utmContent, 120);
  const utmTerm = sanitizeVisitorText(body.utmTerm, 120);
  const fbclid = sanitizeVisitorText(body.fbclid, 120);
  const gclid = sanitizeVisitorText(body.gclid, 120);
  const referrer = sanitizeVisitorText(body.referrer, 200);
  const cleanUa = sanitizeVisitorText(userAgent, 200);

  const phoneHmac = hmacPhone(phoneE164);
  const ipHmac = hmacIp(clientIp);
  const now = new Date();
  const cutoff = new Date(now.getTime() - PHONE_RATE_LIMIT_WINDOW_MS);

  const db = getDb();
  const publicCfg = await getPublicSettingsForOrg(row.lp.orgId);

  // Check & record DB-backed per-phone rate limit cleanly (no raw phone stored).
  const phoneAllowed = await db.transaction(async (tx) => {
    await tx
      .delete(publicSubmissionRateLimits)
      .where(lt(publicSubmissionRateLimits.submittedAt, cutoff));

    const [recent] = await tx
      .select({ cnt: count() })
      .from(publicSubmissionRateLimits)
      .where(
        and(
          eq(publicSubmissionRateLimits.phoneHmac, phoneHmac),
          gte(publicSubmissionRateLimits.submittedAt, cutoff),
        ),
      );

    if (Number(recent?.cnt ?? 0) >= PHONE_RATE_LIMIT_MAX) {
      return false;
    }

    await tx.insert(publicSubmissionRateLimits).values({
      phoneHmac,
      submittedAt: now,
    });
    return true;
  });

  if (!phoneAllowed) {
    throw makeCodedError(
      429,
      "PHONE_RATE_LIMIT_EXCEEDED",
      "Too many enquiries submitted for this phone number. Please try again later.",
    );
  }

  // Resolve campaign from utm_campaign (matched to utm_key in same org), falling back to page's linked campaign.
  let resolvedCampaignId: string | null = row.lp.campaignId;
  if (utmCampaign) {
    const [matchedCampaign] = await db
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(
        and(
          eq(campaigns.orgId, row.lp.orgId),
          eq(campaigns.utmKey, utmCampaign.toLowerCase()),
        ),
      )
      .limit(1);
    if (matchedCampaign) {
      resolvedCampaignId = matchedCampaign.id;
    }
  }

  let resolvedCreativeId: string | null = null;
  if (resolvedCampaignId && utmContent) {
    const [matchedCreative] = await db
      .select({ id: creatives.id })
      .from(creatives)
      .where(
        and(
          eq(creatives.orgId, row.lp.orgId),
          eq(creatives.campaignId, resolvedCampaignId),
          sql`(lower(${creatives.name}) = ${utmContent.toLowerCase()} OR lower(${creatives.externalAdId}) = ${utmContent.toLowerCase()})`,
        ),
      )
      .limit(1);
    if (matchedCreative) {
      resolvedCreativeId = matchedCreative.id;
    }
  }

  const orgMatches = await findDuplicateCandidates({
    db,
    orgId: row.lp.orgId,
    fullName: cleanName,
    locality: cleanLocality,
    phoneE164,
    email: cleanEmail,
  });
  const exact = orgMatches.find(
    (c) => c.matchType === "exact_phone" || c.matchType === "exact_email",
  );

  let createdNewLeadId: string | null = null;
  await db.transaction(async (tx) => {
    const notice = publicCfg.consentNotice;

    if (exact) {
      // Re-enquiry NEVER changes stage or owner; logs timeline event & notifies owner (or Owner/Manager if unassigned).
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, exact.leadId));

      await tx.insert(leadEvents).values({
        orgId: row.lp.orgId,
        leadId: exact.leadId,
        eventType: "re_enquired",
        summary: `Re-enquired via landing page /lp/${row.lp.slug}`,
        metadata: {
          source: "landing_page",
          landingPageId: row.lp.id,
          slug: row.lp.slug,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          utmTerm,
          fbclid,
          gclid,
          referrer,
          note: cleanNote,
        },
      });

      await tx.insert(consentRecords).values({
        orgId: row.lp.orgId,
        contactId: exact.contactId,
        leadId: exact.leadId,
        source: "landing_page",
        channel: "web_form",
        purpose: "enquiry_contact",
        status: "granted",
        noticeVersion: notice.version,
        noticeText: notice.enquiryText,
        noticeHash: notice.noticeHash,
        pageSlug: row.lp.slug,
        ipHmac,
        userAgent: cleanUa,
      });

      if (body.consentMarketing) {
        await tx.insert(consentRecords).values({
          orgId: row.lp.orgId,
          contactId: exact.contactId,
          leadId: exact.leadId,
          source: "landing_page",
          channel: "whatsapp_optin",
          purpose: "marketing_updates",
          status: "granted",
          noticeVersion: notice.version,
          noticeText: notice.marketingText,
          noticeHash: notice.noticeHash,
          pageSlug: row.lp.slug,
          ipHmac,
          userAgent: cleanUa,
        });
      }

      if (exact.ownerId) {
        await tx.insert(notifications).values({
          orgId: row.lp.orgId,
          userId: exact.ownerId,
          type: "lead_re_enquired",
          title: "Lead re-enquired",
          body: `Assigned lead submitted a new enquiry on /lp/${row.lp.slug}.`,
          linkUrl: `/leads/${exact.leadId}`,
        });
      } else {
        const managers = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.orgId, row.lp.orgId),
              eq(users.isActive, true),
              inArray(users.role, ["owner_admin", "manager"]),
            ),
          );
        if (managers.length > 0) {
          await tx.insert(notifications).values(
            managers.map((m) => ({
              orgId: row.lp.orgId,
              userId: m.id,
              type: "lead_re_enquired",
              title: "Unassigned lead re-enquired",
              body: `Unassigned lead submitted a new enquiry on /lp/${row.lp.slug}.`,
              linkUrl: `/leads/${exact.leadId}`,
            })),
          );
        }
      }
    } else {
      // New public lead starts UNASSIGNED (ownerId: null).
      const scoreResult = computeRuleBasedLeadScore({
        source: "landing_page",
        stage: "new",
        createdAt: now,
        tags: resolvedCampaignId ? ["campaign"] : [],
        notesText: cleanNote,
      });

      const [contact] = await tx
        .insert(contacts)
        .values({
          orgId: row.lp.orgId,
          fullName: cleanName,
          primaryPhoneE164: phoneE164,
          email: cleanEmail,
          city: cleanCity,
          locality: cleanLocality,
          preferredLanguage: body.preferredLanguage,
          isDemoSeed: false,
        })
        .returning();

      await tx.insert(contactIdentities).values({
        orgId: row.lp.orgId,
        contactId: contact!.id,
        phoneE164,
        waId: phoneE164.replace("+", ""),
      });

      const [lead] = await tx
        .insert(leads)
        .values({
          orgId: row.lp.orgId,
          contactId: contact!.id,
          projectId: row.lp.projectId,
          ownerId: null,
          campaignId: resolvedCampaignId,
          creativeId: resolvedCreativeId,
          landingPageId: row.lp.id,
          fullName: cleanName,
          preferredLanguage: body.preferredLanguage,
          locality: cleanLocality,
          buyerType: row.lp.template === "nri_investor" ? "nri" : "end_user",
          stage: "new",
          status: "active",
          source: "landing_page",
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          utmTerm,
          fbclid,
          gclid,
          referrer,
          tags: resolvedCampaignId ? ["landing_page", row.lp.slug] : ["landing_page"],
          score: scoreResult.score,
          scoreBand: scoreResult.band,
          scoreReasons: scoreResult.reasons,
          lastActivityAt: now,
          isDemoSeed: false,
        })
        .returning();
      createdNewLeadId = lead!.id;

      await tx.insert(consentRecords).values({
        orgId: row.lp.orgId,
        contactId: contact!.id,
        leadId: lead!.id,
        source: "landing_page",
        channel: "web_form",
        purpose: "enquiry_contact",
        status: "granted",
        noticeVersion: notice.version,
        noticeText: notice.enquiryText,
        noticeHash: notice.noticeHash,
        pageSlug: row.lp.slug,
        ipHmac,
        userAgent: cleanUa,
      });

      if (body.consentMarketing) {
        await tx.insert(consentRecords).values({
          orgId: row.lp.orgId,
          contactId: contact!.id,
          leadId: lead!.id,
          source: "landing_page",
          channel: "whatsapp_optin",
          purpose: "marketing_updates",
          status: "granted",
          noticeVersion: notice.version,
          noticeText: notice.marketingText,
          noticeHash: notice.noticeHash,
          pageSlug: row.lp.slug,
          ipHmac,
          userAgent: cleanUa,
        });
      }

      await tx.insert(leadEvents).values({
        orgId: row.lp.orgId,
        leadId: lead!.id,
        eventType: "created",
        summary: `Lead captured on landing page /lp/${row.lp.slug}`,
        metadata: {
          source: "landing_page",
          landingPageId: row.lp.id,
          slug: row.lp.slug,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          utmTerm,
          fbclid,
          gclid,
          referrer,
        },
      });

      if (cleanNote) {
        await tx.insert(leadEvents).values({
          orgId: row.lp.orgId,
          leadId: lead!.id,
          eventType: "note",
          summary: cleanNote,
          metadata: { body: cleanNote, origin: "public_landing_form" },
        });
      }

      const managers = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.orgId, row.lp.orgId),
            eq(users.isActive, true),
            inArray(users.role, ["owner_admin", "manager"]),
          ),
        );
      if (managers.length > 0) {
        await tx.insert(notifications).values(
          managers.map((m) => ({
            orgId: row.lp.orgId,
            userId: m.id,
            type: "new_public_lead",
            title: "New unassigned landing page lead",
            body: `New enquiry captured via /lp/${row.lp.slug}.`,
            linkUrl: `/leads/${lead!.id}`,
          })),
        );
      }
    }

    await tx
      .update(landingPages)
      .set({
        submissionsCount: sql`${landingPages.submissionsCount} + 1`,
      })
      .where(eq(landingPages.id, row.lp.id));
  });

  if (createdNewLeadId) {
    await safeTriggerAutomations({
      orgId: row.lp.orgId,
      trigger: "lead_created",
      leadId: createdNewLeadId,
    });
  }

  // Always return identical generic success regardless of existing/new lead.
  return genericSuccess;
}

export async function getPublicLegalService() {
  const db = getDb();
  const [org] = await db.select().from(organizations).limit(1);
  const publicCfg = org
    ? await getPublicSettingsForOrg(org.id)
    : {
        publicWhatsappNumber: null,
        consentNotice: {
          ...DEFAULT_CONSENT_NOTICE,
          noticeHash: computeNoticeHash(
            DEFAULT_CONSENT_NOTICE.version,
            DEFAULT_CONSENT_NOTICE.enquiryText,
            DEFAULT_CONSENT_NOTICE.marketingText,
          ),
        },
      };

  return {
    companyName: org?.name ?? "Royal Indian Realty",
    legalNoticeLabel:
      "Template text, to be reviewed by the company's legal counsel",
    consentNotice: publicCfg.consentNotice,
    privacySections: [
      {
        heading: "1. What information we collect",
        body: "When you submit an enquiry form on our landing pages, we collect your name, phone number, optional email address, preferred language, city/locality preference, and campaign attribution parameters (such as UTM source, medium, campaign, and referrer).",
      },
      {
        heading: "2. How consent works (Enquiry vs. WhatsApp Updates)",
        body: "Submitting your enquiry grants permission solely to contact you regarding the requested plot, farmland, or project information (enquiry_contact). Receiving future project launches or promotional messages on WhatsApp requires a separate optional opt-in checkbox (marketing_updates). Each consent record stores the notice version, notice SHA-256 hash, timestamp, page slug, and an irreversible HMAC of the IP address.",
      },
      {
        heading: "3. Data retention, opt-out & contact",
        body: "You may withdraw marketing consent or request deletion of your enquiry details at any time by speaking with our Bengaluru sales desk or replying STOP on WhatsApp.",
      },
    ],
    termsSections: [
      {
        heading: "1. Indicative pricing and availability",
        body: "All plot sizes, farmland acreages, EMIs, and prices displayed on public landing pages are indicative estimates only and subject to official confirmation at the time of formal booking acknowledgement.",
      },
      {
        heading: "2. RERA disclosures",
        body: "Where a project is registered under Karnataka RERA, the official registration number is shown in the footer. Where RERA is listed as not applicable or exempt, that classification is as declared by the company and does not constitute legal advice.",
      },
      {
        heading: "3. Not a legal offer or sale agreement",
        body: "Submitting an online enquiry or viewing an indicative cost sheet does not reserve a plot, create a financial obligation, or form a binding agreement for sale.",
      },
    ],
  };
}
