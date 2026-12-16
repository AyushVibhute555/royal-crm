import { createHash } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  landingPages,
  projects,
  settings,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import {
  landingPageContentSchema,
  PLACEHOLDER_IMAGE_KEYS,
  type LandingPageContent,
} from "./content-schema.js";
import type {
  createLandingPageBodySchema,
  updateLandingPageBodySchema,
  updatePublicLandingSettingsBodySchema,
} from "./schemas.js";

export const DEFAULT_CONSENT_NOTICE = {
  version: "v2026.01",
  enquiryText:
    "I authorise Royal Indian Realty and its authorised advisors to contact me via phone, SMS, email or WhatsApp regarding this enquiry.",
  marketingText:
    "Send me future project launches, price updates and site-visit invitations on WhatsApp (optional, you can opt out anytime).",
};

export function computeNoticeHash(version: string, enquiryText: string, marketingText: string): string {
  return createHash("sha256")
    .update(`${version}\n${enquiryText}\n${marketingText}`)
    .digest("hex");
}

export function buildProjectReraLine(project: {
  reraStatus: string;
  reraNumber: string | null;
  reraDeclaration: string | null;
} | null): string {
  if (!project) {
    return "Project RERA details shown per official developer declaration.";
  }
  if (project.reraStatus === "registered") {
    return project.reraNumber
      ? `Karnataka RERA Reg. No: ${project.reraNumber}`
      : "RERA registration pending disclosure";
  }
  if (project.reraStatus === "exempt") {
    return `RERA Status: Exempt (${project.reraDeclaration ?? "Not applicable as declared by company, not legal advice"})`;
  }
  return `Not applicable (as declared by company, not legal advice)${project.reraDeclaration ? ` — ${project.reraDeclaration}` : ""}`;
}

function assertLandingPagesAccess(user: AuthUserContext): string {
  if (
    user.role !== "owner_admin" &&
    user.role !== "manager" &&
    user.role !== "marketing"
  ) {
    throw new AuthorizationError(
      "Landing page management is restricted for the Agent role",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

export async function getPublicSettingsForOrg(orgId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.orgId, orgId));

  let publicWhatsappNumber: string | null = "+918040009000";
  let notice = { ...DEFAULT_CONSENT_NOTICE };

  for (const row of rows) {
    if (row.key === "public_whatsapp_number") {
      if (row.value === null) {
        publicWhatsappNumber = null;
      } else if (typeof row.value === "string") {
        publicWhatsappNumber = row.value;
      } else if (
        typeof row.value === "object" &&
        row.value !== null &&
        "number" in row.value
      ) {
        const val = (row.value as { number?: unknown }).number;
        publicWhatsappNumber = typeof val === "string" && val.trim() ? val.trim() : null;
      }
    }
    if (row.key === "public_consent_notice" && typeof row.value === "object" && row.value !== null) {
      const obj = row.value as Record<string, unknown>;
      notice = {
        version:
          typeof obj.version === "string" && obj.version.trim()
            ? obj.version.trim()
            : DEFAULT_CONSENT_NOTICE.version,
        enquiryText:
          typeof obj.enquiryText === "string" && obj.enquiryText.trim()
            ? obj.enquiryText.trim()
            : DEFAULT_CONSENT_NOTICE.enquiryText,
        marketingText:
          typeof obj.marketingText === "string" && obj.marketingText.trim()
            ? obj.marketingText.trim()
            : DEFAULT_CONSENT_NOTICE.marketingText,
      };
    }
  }

  return {
    publicWhatsappNumber,
    consentNotice: {
      ...notice,
      noticeHash: computeNoticeHash(notice.version, notice.enquiryText, notice.marketingText),
    },
  };
}

function serializeLandingSummary(row: {
  lp: typeof landingPages.$inferSelect;
  projectName: string | null;
  projectReraStatus: string | null;
  projectReraNumber: string | null;
  campaignName: string | null;
  campaignUtmKey: string | null;
}) {
  const views = row.lp.viewsCount;
  const subs = row.lp.submissionsCount;
  return {
    id: row.lp.id,
    slug: row.lp.slug,
    title: row.lp.title,
    publishedTitle: row.lp.publishedTitle,
    template: row.lp.template,
    language: row.lp.language,
    projectId: row.lp.projectId,
    projectName: row.projectName,
    projectReraStatus: row.projectReraStatus,
    projectReraNumber: row.projectReraNumber,
    campaignId: row.lp.campaignId,
    campaignName: row.campaignName,
    campaignUtmKey: row.campaignUtmKey,
    viewsCount: views,
    submissionsCount: subs,
    conversionRatePct: views > 0 ? Number(((subs / views) * 100).toFixed(2)) : null,
    isPublished: row.lp.isPublished,
    publishedAt: row.lp.publishedAt?.toISOString() ?? null,
    unpublishedAt: row.lp.unpublishedAt?.toISOString() ?? null,
    updatedAt: row.lp.updatedAt.toISOString(),
    createdAt: row.lp.createdAt.toISOString(),
  };
}

export async function listLandingPagesService(user: AuthUserContext) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const rows = await db
    .select({
      lp: landingPages,
      projectName: projects.name,
      projectReraStatus: projects.reraStatus,
      projectReraNumber: projects.reraNumber,
      campaignName: campaigns.name,
      campaignUtmKey: campaigns.utmKey,
    })
    .from(landingPages)
    .leftJoin(projects, eq(landingPages.projectId, projects.id))
    .leftJoin(campaigns, eq(landingPages.campaignId, campaigns.id))
    .where(eq(landingPages.orgId, orgId))
    .orderBy(desc(landingPages.updatedAt));

  return {
    items: rows.map(serializeLandingSummary),
    placeholderImages: [...PLACEHOLDER_IMAGE_KEYS],
  };
}

export async function getLandingPageDetailService(
  user: AuthUserContext,
  landingPageId: string,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const [row] = await db
    .select({
      lp: landingPages,
      projectName: projects.name,
      projectReraStatus: projects.reraStatus,
      projectReraNumber: projects.reraNumber,
      projectReraDeclaration: projects.reraDeclaration,
      campaignName: campaigns.name,
      campaignUtmKey: campaigns.utmKey,
    })
    .from(landingPages)
    .leftJoin(projects, eq(landingPages.projectId, projects.id))
    .leftJoin(campaigns, eq(landingPages.campaignId, campaigns.id))
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.id, landingPageId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Landing page not found", 404);
  }

  return {
    ...serializeLandingSummary(row),
    contentJson: landingPageContentSchema.parse(row.lp.contentJson),
    publishedContentJson: row.lp.publishedContentJson
      ? landingPageContentSchema.parse(row.lp.publishedContentJson)
      : null,
    reraLine: buildProjectReraLine(
      row.projectReraStatus
        ? {
            reraStatus: row.projectReraStatus,
            reraNumber: row.projectReraNumber,
            reraDeclaration: row.projectReraDeclaration,
          }
        : null,
    ),
  };
}

export async function getAuthenticatedLandingPreviewService(
  user: AuthUserContext,
  landingPageId: string,
) {
  const orgId = assertLandingPagesAccess(user);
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
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.id, landingPageId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Landing page not found", 404);
  }

  const publicCfg = await getPublicSettingsForOrg(orgId);
  return {
    id: row.lp.id,
    slug: row.lp.slug,
    title: row.lp.title,
    template: row.lp.template,
    defaultLanguage: row.lp.language,
    isPublished: row.lp.isPublished,
    isPreview: true,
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
    content: landingPageContentSchema.parse(row.lp.contentJson),
    whatsappNumber: publicCfg.publicWhatsappNumber,
    consentNotice: publicCfg.consentNotice,
  };
}

export async function createLandingPageService(
  user: AuthUserContext,
  body: z.infer<typeof createLandingPageBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const [existingSlug] = await db
    .select({ id: landingPages.id })
    .from(landingPages)
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.slug, body.slug)))
    .limit(1);
  if (existingSlug) {
    throw new AuthorizationError(
      `Landing page slug "${body.slug}" is already in use`,
      409,
    );
  }

  if (body.projectId) {
    const [proj] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.orgId, orgId), eq(projects.id, body.projectId)))
      .limit(1);
    if (!proj) throw new AuthorizationError("Project not found", 404);
  }
  if (body.campaignId) {
    const [camp] = await db
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(and(eq(campaigns.orgId, orgId), eq(campaigns.id, body.campaignId)))
      .limit(1);
    if (!camp) throw new AuthorizationError("Campaign not found", 404);
  }

  const [created] = await db
    .insert(landingPages)
    .values({
      orgId,
      slug: body.slug,
      title: body.title,
      template: body.template,
      language: body.language,
      projectId: body.projectId ?? null,
      campaignId: body.campaignId ?? null,
      contentJson: body.contentJson,
      isPublished: false,
    })
    .returning();

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "landing_page_created",
    targetType: "landing_page",
    targetId: created!.id,
    ipAddress,
    metadata: { slug: created!.slug, template: created!.template },
  });

  return getLandingPageDetailService(user, created!.id);
}

export async function updateLandingPageService(
  user: AuthUserContext,
  landingPageId: string,
  body: z.infer<typeof updateLandingPageBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const [existing] = await db
    .select()
    .from(landingPages)
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.id, landingPageId)))
    .limit(1);
  if (!existing) {
    throw new AuthorizationError("Landing page not found", 404);
  }

  if (body.slug && body.slug !== existing.slug) {
    const [clash] = await db
      .select({ id: landingPages.id })
      .from(landingPages)
      .where(
        and(
          eq(landingPages.orgId, orgId),
          eq(landingPages.slug, body.slug),
          ne(landingPages.id, landingPageId),
        ),
      )
      .limit(1);
    if (clash) {
      throw new AuthorizationError(`Slug "${body.slug}" is already in use`, 409);
    }
  }

  // Updates draft fields ONLY. Public snapshot updates strictly on Publish.
  await db
    .update(landingPages)
    .set({
      ...(body.slug !== undefined ? { slug: body.slug } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.template !== undefined ? { template: body.template } : {}),
      ...(body.language !== undefined ? { language: body.language } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
      ...(body.campaignId !== undefined ? { campaignId: body.campaignId } : {}),
      ...(body.contentJson !== undefined ? { contentJson: body.contentJson } : {}),
      updatedAt: new Date(),
    })
    .where(eq(landingPages.id, landingPageId));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "landing_page_updated",
    targetType: "landing_page",
    targetId: landingPageId,
    ipAddress,
    metadata: { updatedFields: Object.keys(body) },
  });

  return getLandingPageDetailService(user, landingPageId);
}

export async function publishLandingPageService(
  user: AuthUserContext,
  landingPageId: string,
  ipAddress: string | null,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const [row] = await db
    .select({
      lp: landingPages,
      project: projects,
    })
    .from(landingPages)
    .leftJoin(projects, eq(landingPages.projectId, projects.id))
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.id, landingPageId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Landing page not found", 404);
  }

  if (
    row.project &&
    row.project.reraStatus === "registered" &&
    (!row.project.reraNumber || !row.project.reraNumber.trim())
  ) {
    throw new AuthorizationError(
      `Cannot publish landing page: project "${row.project.name}" is marked RERA registered but has no RERA registration number.`,
      422,
    );
  }

  const validatedContent: LandingPageContent = landingPageContentSchema.parse(
    row.lp.contentJson,
  );
  const now = new Date();

  await db
    .update(landingPages)
    .set({
      isPublished: true,
      publishedTitle: row.lp.title,
      publishedContentJson: validatedContent,
      publishedAt: now,
      updatedAt: now,
    })
    .where(eq(landingPages.id, landingPageId));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "landing_page_published",
    targetType: "landing_page",
    targetId: landingPageId,
    ipAddress,
    metadata: { slug: row.lp.slug, publishedAt: now.toISOString() },
  });

  return getLandingPageDetailService(user, landingPageId);
}

export async function unpublishLandingPageService(
  user: AuthUserContext,
  landingPageId: string,
  ipAddress: string | null,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();

  const [existing] = await db
    .select()
    .from(landingPages)
    .where(and(eq(landingPages.orgId, orgId), eq(landingPages.id, landingPageId)))
    .limit(1);

  if (!existing) {
    throw new AuthorizationError("Landing page not found", 404);
  }

  const now = new Date();
  await db
    .update(landingPages)
    .set({
      isPublished: false,
      unpublishedAt: now,
      updatedAt: now,
    })
    .where(eq(landingPages.id, landingPageId));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "landing_page_unpublished",
    targetType: "landing_page",
    targetId: landingPageId,
    ipAddress,
    metadata: { slug: existing.slug, unpublishedAt: now.toISOString() },
  });

  return getLandingPageDetailService(user, landingPageId);
}

export async function getPublicLandingSettingsService(user: AuthUserContext) {
  const orgId = assertLandingPagesAccess(user);
  return getPublicSettingsForOrg(orgId);
}

export async function updatePublicLandingSettingsService(
  user: AuthUserContext,
  body: z.infer<typeof updatePublicLandingSettingsBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertLandingPagesAccess(user);
  const db = getDb();
  const current = await getPublicSettingsForOrg(orgId);

  if (body.publicWhatsappNumber !== undefined) {
    const val = body.publicWhatsappNumber ? { number: body.publicWhatsappNumber } : null;
    await db
      .insert(settings)
      .values({
        orgId,
        key: "public_whatsapp_number",
        value: val,
        updatedById: user.id,
      })
      .onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value: val, updatedById: user.id, updatedAt: new Date() },
      });
  }

  if (
    body.consentVersion !== undefined ||
    body.enquiryNoticeText !== undefined ||
    body.marketingNoticeText !== undefined
  ) {
    const nextNotice = {
      version: body.consentVersion ?? current.consentNotice.version,
      enquiryText: body.enquiryNoticeText ?? current.consentNotice.enquiryText,
      marketingText:
        body.marketingNoticeText ?? current.consentNotice.marketingText,
    };
    await db
      .insert(settings)
      .values({
        orgId,
        key: "public_consent_notice",
        value: nextNotice,
        updatedById: user.id,
      })
      .onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value: nextNotice, updatedById: user.id, updatedAt: new Date() },
      });
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "public_landing_settings_updated",
    targetType: "settings",
    targetId: orgId,
    ipAddress,
    metadata: { updatedFields: Object.keys(body) },
  });

  return getPublicSettingsForOrg(orgId);
}
