import { and, count, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  adSpendDaily,
  campaigns,
  creatives,
  projects,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import { getDateStringIST } from "../bookings/pricing-schedule.js";
import { previewAdSpendCsv } from "./ad-spend-csv.js";
import { queryCampaignPerformanceSql } from "./repository.js";
import type {
  adSpendConfirmBodySchema,
  createCampaignBodySchema,
  createCreativeBodySchema,
  performanceQuerySchema,
  updateCampaignBodySchema,
} from "./schemas.js";
import { normalizeUtmKey } from "./utm-builder.js";

function assertCampaignsAccess(user: AuthUserContext): string {
  if (
    user.role !== "owner_admin" &&
    user.role !== "manager" &&
    user.role !== "marketing"
  ) {
    throw new AuthorizationError(
      "Campaigns & ad-spend management are restricted for the Agent role",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

export async function listCampaignsService(user: AuthUserContext) {
  const orgId = assertCampaignsAccess(user);
  const env = getEnv();
  const db = getDb();

  const [campRows, creativeCounts] = await Promise.all([
    db
      .select({
        campaign: campaigns,
        projectName: projects.name,
      })
      .from(campaigns)
      .leftJoin(projects, eq(campaigns.projectId, projects.id))
      .where(eq(campaigns.orgId, orgId))
      .orderBy(desc(campaigns.createdAt)),
    db
      .select({ campaignId: creatives.campaignId, cnt: count() })
      .from(creatives)
      .where(eq(creatives.orgId, orgId))
      .groupBy(creatives.campaignId),
  ]);

  const countMap = new Map(
    creativeCounts.map((r) => [r.campaignId, Number(r.cnt)]),
  );

  return {
    items: campRows.map(({ campaign: c, projectName }) => ({
      id: c.id,
      name: c.name,
      utmKey: c.utmKey,
      channel: c.channel,
      objective: c.objective,
      budgetInr: c.budgetInr,
      targetLocalities: c.targetLocalities ?? [],
      projectId: c.projectId,
      projectName,
      externalId: c.externalCampaignId,
      status: c.status,
      startsAt: c.startsAt?.toISOString() ?? null,
      endsAt: c.endsAt?.toISOString() ?? null,
      creativesCount: countMap.get(c.id) ?? 0,
      createdAt: c.createdAt.toISOString(),
    })),
    isDemoMode: env.DEMO_MODE,
  };
}

export async function getCampaignDetailService(
  user: AuthUserContext,
  campaignId: string,
) {
  const orgId = assertCampaignsAccess(user);
  const env = getEnv();
  const db = getDb();

  const [row] = await db
    .select({
      campaign: campaigns,
      projectName: projects.name,
    })
    .from(campaigns)
    .leftJoin(projects, eq(campaigns.projectId, projects.id))
    .where(and(eq(campaigns.orgId, orgId), eq(campaigns.id, campaignId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Campaign not found", 404);
  }

  const [crRows, spendRows] = await Promise.all([
    db
      .select()
      .from(creatives)
      .where(and(eq(creatives.orgId, orgId), eq(creatives.campaignId, campaignId)))
      .orderBy(desc(creatives.createdAt)),
    db
      .select({
        spend: adSpendDaily,
        creativeName: creatives.name,
      })
      .from(adSpendDaily)
      .leftJoin(creatives, eq(adSpendDaily.creativeId, creatives.id))
      .where(
        and(eq(adSpendDaily.orgId, orgId), eq(adSpendDaily.campaignId, campaignId)),
      )
      .orderBy(desc(adSpendDaily.spendDate))
      .limit(30),
  ]);

  const c = row.campaign;
  return {
    campaign: {
      id: c.id,
      name: c.name,
      utmKey: c.utmKey,
      channel: c.channel,
      objective: c.objective,
      budgetInr: c.budgetInr,
      targetLocalities: c.targetLocalities ?? [],
      projectId: c.projectId,
      projectName: row.projectName,
      externalId: c.externalCampaignId,
      status: c.status,
      startsAt: c.startsAt?.toISOString() ?? null,
      endsAt: c.endsAt?.toISOString() ?? null,
      creativesCount: crRows.length,
      createdAt: c.createdAt.toISOString(),
    },
    creatives: crRows.map((cr) => ({
      id: cr.id,
      campaignId: cr.campaignId,
      name: cr.name,
      format: cr.format,
      headline: cr.headline,
      language: cr.language,
      externalId: cr.externalAdId,
      createdAt: cr.createdAt.toISOString(),
    })),
    recentSpend: spendRows.map(({ spend, creativeName }) => ({
      id: spend.id,
      spendDate: spend.spendDate,
      spendPaise: spend.spendPaise,
      impressions: spend.impressions,
      clicks: spend.clicks,
      source: spend.source,
      noteLabel: spend.noteLabel,
      creativeName,
    })),
    isDemoMode: env.DEMO_MODE,
  };
}

export async function createCampaignService(
  user: AuthUserContext,
  body: z.infer<typeof createCampaignBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertCampaignsAccess(user);
  const db = getDb();
  const utmKey = normalizeUtmKey(body.utmKey);

  try {
    const [inserted] = await db
      .insert(campaigns)
      .values({
        orgId,
        projectId: body.projectId ?? null,
        name: body.name.trim(),
        utmKey,
        channel: body.channel,
        objective: body.objective.trim(),
        budgetInr: body.budgetInr,
        targetLocalities: body.targetLocalities,
        status: body.status,
        externalCampaignId: body.externalId?.trim() || null,
        startsAt: body.startsAt ? new Date(body.startsAt) : null,
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
      })
      .returning({ id: campaigns.id });

    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "campaign_created",
      targetType: "campaign",
      targetId: inserted!.id,
      ipAddress,
      metadata: { name: body.name, utmKey, channel: body.channel },
    });

    return getCampaignDetailService(user, inserted!.id);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "23505") {
      throw new AuthorizationError(
        `A campaign with utmKey "${utmKey}" already exists`,
        409,
      );
    }
    throw err;
  }
}

export async function updateCampaignService(
  user: AuthUserContext,
  campaignId: string,
  body: z.infer<typeof updateCampaignBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertCampaignsAccess(user);
  const db = getDb();

  const [existing] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.orgId, orgId)))
    .limit(1);
  if (!existing) {
    throw new AuthorizationError("Campaign not found", 404);
  }

  const nextUtmKey =
    body.utmKey !== undefined ? normalizeUtmKey(body.utmKey) : undefined;

  try {
    await db
      .update(campaigns)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(nextUtmKey !== undefined ? { utmKey: nextUtmKey } : {}),
        ...(body.channel !== undefined ? { channel: body.channel } : {}),
        ...(body.objective !== undefined
          ? { objective: body.objective.trim() }
          : {}),
        ...(body.budgetInr !== undefined ? { budgetInr: body.budgetInr } : {}),
        ...(body.targetLocalities !== undefined
          ? { targetLocalities: body.targetLocalities }
          : {}),
        ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
        ...(body.externalId !== undefined
          ? { externalCampaignId: body.externalId?.trim() || null }
          : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.startsAt !== undefined
          ? { startsAt: body.startsAt ? new Date(body.startsAt) : null }
          : {}),
        ...(body.endsAt !== undefined
          ? { endsAt: body.endsAt ? new Date(body.endsAt) : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(campaigns.id, campaignId));
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "23505") {
      throw new AuthorizationError(
        `A campaign with utmKey "${nextUtmKey}" already exists`,
        409,
      );
    }
    throw err;
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "campaign_updated",
    targetType: "campaign",
    targetId: campaignId,
    ipAddress,
  });

  return getCampaignDetailService(user, campaignId);
}

export async function createCreativeService(
  user: AuthUserContext,
  campaignId: string,
  body: z.infer<typeof createCreativeBodySchema>,
) {
  const orgId = assertCampaignsAccess(user);
  const db = getDb();

  const [camp] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.orgId, orgId)))
    .limit(1);
  if (!camp) {
    throw new AuthorizationError("Campaign not found", 404);
  }

  const [created] = await db
    .insert(creatives)
    .values({
      orgId,
      campaignId,
      name: body.name.trim(),
      format: body.format,
      headline: body.headline.trim(),
      language: body.language,
      externalAdId: body.externalId?.trim() || null,
    })
    .returning();

  return {
    id: created!.id,
    campaignId: created!.campaignId,
    name: created!.name,
    format: created!.format,
    headline: created!.headline,
    language: created!.language,
    externalId: created!.externalAdId,
    createdAt: created!.createdAt.toISOString(),
  };
}

export async function getCampaignPerformanceService(
  user: AuthUserContext,
  query: z.infer<typeof performanceQuerySchema>,
) {
  const orgId = assertCampaignsAccess(user);
  const env = getEnv();
  const stats = await queryCampaignPerformanceSql({
    orgId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    projectId: query.projectId,
    campaignId: query.campaignId,
  });

  return {
    ...stats,
    isSampleData: env.DEMO_MODE,
  };
}

export async function previewAdSpendImportService(
  user: AuthUserContext,
  input: { buffer: Buffer; filename?: string; mimetype?: string },
) {
  const orgId = assertCampaignsAccess(user);
  return previewAdSpendCsv({ orgId, ...input });
}

export async function confirmAdSpendImportService(
  user: AuthUserContext,
  body: z.infer<typeof adSpendConfirmBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertCampaignsAccess(user);
  const db = getDb();

  await db.transaction(async (tx) => {
    for (const row of body.rows) {
      await tx.execute(sql`
        INSERT INTO "ad_spend_daily" (
          "org_id", "campaign_id", "creative_id", "spend_date",
          "spend_paise", "source", "note_label", "impressions", "clicks"
        )
        VALUES (
          ${orgId}, ${row.campaignId}, ${row.creativeId}, ${row.spendDate}::date,
          ${row.spendPaise}, 'csv_import', NULL, ${row.impressions}, ${row.clicks}
        )
        ON CONFLICT (
          "org_id",
          "campaign_id",
          COALESCE("creative_id", '00000000-0000-0000-0000-000000000000'::uuid),
          "spend_date"
        )
        DO UPDATE SET
          "spend_paise" = EXCLUDED."spend_paise",
          "source" = 'csv_import',
          "impressions" = EXCLUDED."impressions",
          "clicks" = EXCLUDED."clicks"
      `);
    }
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "ad_spend_imported",
    targetType: "ad_spend_daily",
    ipAddress,
    metadata: {
      rowCount: body.rows.length,
      filename: body.filename ?? "ad-spend.csv",
    },
  });

  return { upsertedCount: body.rows.length };
}

export async function syncMockAdSpendService(
  user: AuthUserContext,
  ipAddress: string | null,
) {
  const orgId = assertCampaignsAccess(user);
  const env = getEnv();
  if (!env.DEMO_MODE) {
    throw new AuthorizationError(
      "Simulated ad-spend sync is available only when DEMO_MODE=true",
      403,
    );
  }

  const db = getDb();
  const activeCamps = await db
    .select({ id: campaigns.id, channel: campaigns.channel })
    .from(campaigns)
    .where(and(eq(campaigns.orgId, orgId), eq(campaigns.status, "active")));

  const todayIST = getDateStringIST(new Date());
  let upserted = 0;

  await db.transaction(async (tx) => {
    for (const camp of activeCamps) {
      const basePaise =
        camp.channel === "linkedin"
          ? 750_000
          : camp.channel === "meta"
            ? 520_000
            : 280_000;
      await tx.execute(sql`
        INSERT INTO "ad_spend_daily" (
          "org_id", "campaign_id", "creative_id", "spend_date",
          "spend_paise", "source", "note_label", "impressions", "clicks"
        )
        VALUES (
          ${orgId}, ${camp.id}, NULL, ${todayIST}::date,
          ${basePaise}, 'simulated', 'Simulated', 1800, 42
        )
        ON CONFLICT (
          "org_id",
          "campaign_id",
          COALESCE("creative_id", '00000000-0000-0000-0000-000000000000'::uuid),
          "spend_date"
        )
        DO UPDATE SET
          "spend_paise" = EXCLUDED."spend_paise",
          "source" = 'simulated',
          "note_label" = 'Simulated',
          "impressions" = EXCLUDED."impressions",
          "clicks" = EXCLUDED."clicks"
      `);
      upserted += 1;
    }
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "ad_spend_sync_mock",
    targetType: "ad_spend_daily",
    ipAddress,
    metadata: { upserted, spendDate: todayIST, label: "Simulated" },
  });

  return { upserted, spendDate: todayIST, label: "Simulated" as const };
}
