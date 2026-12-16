import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  auditLogs,
  campaigns,
  consentRecords,
  contacts,
  creatives,
  inventoryHolds,
  landingPages,
  leadEvents,
  leads,
  parcels,
  plots,
  projects,
  savedViews,
  settings,
  tasks,
  users,
} from "../../db/schema/index.js";
import type { RawLeadRecord } from "./serializers.js";

export interface LeadListFilters {
  orgId: string | null;
  ownerOnlyUserId?: string;
  page: number;
  pageSize: number;
  q?: string;
  stage?: string;
  source?: string;
  campaignId?: string;
  projectId?: string;
  ownerId?: string;
  unassigned?: boolean;
  locality?: string;
  tag?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: "createdAt" | "lastActivityAt" | "score" | "fullName" | "stage";
  sortDir: "asc" | "desc";
}

function buildLeadWhereConditions(filters: LeadListFilters): SQL[] {
  const conditions: SQL[] = [];
  if (filters.orgId) {
    conditions.push(eq(leads.orgId, filters.orgId));
  }
  if (filters.ownerOnlyUserId) {
    conditions.push(eq(leads.ownerId, filters.ownerOnlyUserId));
    if (filters.unassigned) {
      conditions.push(isNull(leads.ownerId));
    }
  } else if (filters.unassigned || filters.ownerId === "unassigned") {
    conditions.push(isNull(leads.ownerId));
  } else if (filters.ownerId) {
    conditions.push(eq(leads.ownerId, filters.ownerId));
  }
  if (filters.stage) {
    conditions.push(eq(leads.stage, filters.stage as typeof leads.stage.enumValues[number]));
  }
  if (filters.source) {
    conditions.push(eq(leads.source, filters.source as typeof leads.source.enumValues[number]));
  }
  if (filters.campaignId) {
    conditions.push(eq(leads.campaignId, filters.campaignId));
  }
  if (filters.projectId) {
    conditions.push(eq(leads.projectId, filters.projectId));
  }
  if (filters.locality) {
    conditions.push(sql`lower(${leads.locality}) = ${filters.locality.toLowerCase()}`);
  }
  if (filters.tag) {
    conditions.push(sql`${filters.tag} = ANY(${leads.tags})`);
  }
  if (filters.dateFrom) {
    const d = new Date(filters.dateFrom);
    if (!Number.isNaN(d.getTime())) {
      conditions.push(gte(leads.createdAt, d));
    }
  }
  if (filters.dateTo) {
    const d = new Date(filters.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      conditions.push(lte(leads.createdAt, d));
    }
  }
  if (filters.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim()}%`;
    conditions.push(
      or(
        sql`${leads.fullName} ILIKE ${pattern}`,
        sql`${leads.locality} ILIKE ${pattern}`,
        sql`${contacts.primaryPhoneE164} ILIKE ${pattern}`,
        sql`${contacts.email} ILIKE ${pattern}`,
      )!,
    );
  }
  return conditions;
}

export async function findLeadsPaginated(filters: LeadListFilters): Promise<{
  total: number;
  rows: RawLeadRecord[];
}> {
  const db = getDb();
  const conditions = buildLeadWhereConditions(filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ value: count() })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .where(whereClause);

  const sortCol =
    filters.sortBy === "score"
      ? leads.score
      : filters.sortBy === "fullName"
        ? leads.fullName
        : filters.sortBy === "stage"
          ? leads.stage
          : filters.sortBy === "lastActivityAt"
            ? leads.lastActivityAt
            : leads.createdAt;
  const orderExpr = filters.sortDir === "asc" ? asc(sortCol) : desc(sortCol);
  const offset = (filters.page - 1) * filters.pageSize;

  const rows = await db
    .select({
      id: leads.id,
      fullName: leads.fullName,
      stage: leads.stage,
      status: leads.status,
      source: leads.source,
      locality: leads.locality,
      preferredLanguage: leads.preferredLanguage,
      buyerType: leads.buyerType,
      score: leads.score,
      scoreBand: leads.scoreBand,
      scoreReasons: leads.scoreReasons,
      budgetMinInr: leads.budgetMinInr,
      budgetMaxInr: leads.budgetMaxInr,
      tags: leads.tags,
      bookingDetailsPending: leads.bookingDetailsPending,
      lostReason: leads.lostReason,
      lostNote: leads.lostNote,
      ownerId: leads.ownerId,
      ownerName: users.name,
      projectId: leads.projectId,
      projectName: projects.name,
      campaignId: leads.campaignId,
      campaignName: campaigns.name,
      lastActivityAt: leads.lastActivityAt,
      createdAt: leads.createdAt,
      contactId: contacts.id,
      contactFullName: contacts.fullName,
      primaryPhoneE164: contacts.primaryPhoneE164,
      email: contacts.email,
      city: contacts.city,
      contactLocality: contacts.locality,
      contactLang: contacts.preferredLanguage,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .leftJoin(users, eq(leads.ownerId, users.id))
    .leftJoin(projects, eq(leads.projectId, projects.id))
    .leftJoin(campaigns, eq(leads.campaignId, campaigns.id))
    .where(whereClause)
    .orderBy(orderExpr, desc(leads.createdAt))
    .limit(filters.pageSize)
    .offset(offset);

  return {
    total: Number(countRow?.value ?? 0),
    rows: rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      stage: row.stage,
      status: row.status,
      source: row.source,
      locality: row.locality,
      preferredLanguage: row.preferredLanguage,
      buyerType: row.buyerType,
      score: row.score,
      scoreBand: row.scoreBand,
      scoreReasons: row.scoreReasons ?? [],
      budgetMinInr: row.budgetMinInr,
      budgetMaxInr: row.budgetMaxInr,
      tags: row.tags ?? [],
      bookingDetailsPending: row.bookingDetailsPending,
      lostReason: row.lostReason,
      lostNote: row.lostNote,
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      projectId: row.projectId,
      projectName: row.projectName,
      campaignId: row.campaignId,
      campaignName: row.campaignName,
      lastActivityAt: row.lastActivityAt,
      createdAt: row.createdAt,
      contact: {
        id: row.contactId,
        fullName: row.contactFullName,
        primaryPhoneE164: row.primaryPhoneE164,
        email: row.email,
        city: row.city,
        locality: row.contactLocality,
        preferredLanguage: row.contactLang,
      },
    })),
  };
}

export async function findLeadOptions(orgId: string | null) {
  const db = getDb();
  const orgCond = orgId ? eq(projects.orgId, orgId) : undefined;

  const projectRows = await db
    .select({ id: projects.id, name: projects.name, city: projects.city })
    .from(projects)
    .where(orgCond)
    .orderBy(asc(projects.name));

  const campaignRows = await db
    .select({ id: campaigns.id, name: campaigns.name, channel: campaigns.channel })
    .from(campaigns)
    .where(orgId ? eq(campaigns.orgId, orgId) : undefined)
    .orderBy(asc(campaigns.name));

  const ownerRows = await db
    .select({ id: users.id, name: users.name, role: users.role })
    .from(users)
    .where(and(orgId ? eq(users.orgId, orgId) : undefined, eq(users.isActive, true)))
    .orderBy(asc(users.name));

  const localityRows = await db
    .selectDistinct({ locality: leads.locality })
    .from(leads)
    .where(orgId ? eq(leads.orgId, orgId) : undefined);

  const tagRows = await db
    .select({ tag: sql<string>`distinct unnest(${leads.tags})` })
    .from(leads)
    .where(orgId ? eq(leads.orgId, orgId) : undefined);

  return {
    projects: projectRows,
    campaigns: campaignRows,
    owners: ownerRows,
    localities: localityRows
      .map((r) => r.locality)
      .filter((v): v is string => Boolean(v))
      .sort(),
    tags: tagRows.map((r) => r.tag).filter(Boolean).sort(),
  };
}

export async function findLeadDetailById(leadId: string, orgId: string | null) {
  const db = getDb();
  const [row] = await db
    .select({
      lead: leads,
      contact: contacts,
      ownerName: users.name,
      projectName: projects.name,
      campaignName: campaigns.name,
      creativeName: creatives.name,
      landingPageSlug: landingPages.slug,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .leftJoin(users, eq(leads.ownerId, users.id))
    .leftJoin(projects, eq(leads.projectId, projects.id))
    .leftJoin(campaigns, eq(leads.campaignId, campaigns.id))
    .leftJoin(creatives, eq(leads.creativeId, creatives.id))
    .leftJoin(landingPages, eq(leads.landingPageId, landingPages.id))
    .where(and(eq(leads.id, leadId), orgId ? eq(leads.orgId, orgId) : undefined))
    .limit(1);

  if (!row) {
    return null;
  }

  const plotRows =
    row.lead.interestedPlotIds.length > 0
      ? await db
          .select({
            id: plots.id,
            plotNumber: plots.plotNumber,
            areaSqft: plots.areaSqft,
            status: plots.status,
          })
          .from(plots)
          .where(inArray(plots.id, row.lead.interestedPlotIds))
      : [];

  const taskRows = await db
    .select({
      id: tasks.id,
      leadId: tasks.leadId,
      title: tasks.title,
      description: tasks.description,
      taskType: tasks.taskType,
      dueAt: tasks.dueAt,
      status: tasks.status,
      completedAt: tasks.completedAt,
      assignedToId: tasks.assignedToId,
      assignedToName: users.name,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .leftJoin(users, eq(tasks.assignedToId, users.id))
    .where(eq(tasks.leadId, leadId))
    .orderBy(asc(tasks.status), asc(tasks.dueAt));

  const eventRows = await db
    .select({
      id: leadEvents.id,
      eventType: leadEvents.eventType,
      summary: leadEvents.summary,
      actorName: users.name,
      metadata: leadEvents.metadata,
      createdAt: leadEvents.createdAt,
    })
    .from(leadEvents)
    .leftJoin(users, eq(leadEvents.actorId, users.id))
    .where(eq(leadEvents.leadId, leadId))
    .orderBy(desc(leadEvents.createdAt));

  const [consentRow] = await db
    .select({
      status: consentRecords.status,
      channel: consentRecords.channel,
      noticeText: consentRecords.noticeText,
      consentedAt: consentRecords.consentedAt,
    })
    .from(consentRecords)
    .where(eq(consentRecords.leadId, leadId))
    .orderBy(desc(consentRecords.consentedAt))
    .limit(1);

  const activeHoldRows = await db
    .select({
      holdId: inventoryHolds.id,
      assetType: inventoryHolds.assetType,
      plotId: inventoryHolds.plotId,
      parcelId: inventoryHolds.parcelId,
      heldByUserId: inventoryHolds.heldByUserId,
      expiresAt: inventoryHolds.expiresAt,
      plotNumber: plots.plotNumber,
      plotProjectId: plots.projectId,
      plotAreaSqft: plots.areaSqft,
      plotTotalPriceInr: plots.totalPriceInr,
      parcelCode: parcels.parcelCode,
      parcelProjectId: parcels.projectId,
      parcelAreaSqft: parcels.areaSqft,
      parcelTotalPriceInr: parcels.totalPriceInr,
    })
    .from(inventoryHolds)
    .leftJoin(plots, eq(inventoryHolds.plotId, plots.id))
    .leftJoin(parcels, eq(inventoryHolds.parcelId, parcels.id))
    .where(and(eq(inventoryHolds.leadId, leadId), isNull(inventoryHolds.releasedAt)))
    .orderBy(asc(inventoryHolds.expiresAt));

  const projectIds = Array.from(
    new Set(
      activeHoldRows
        .map((r) => r.plotProjectId ?? r.parcelProjectId)
        .filter((v): v is string => Boolean(v)),
    ),
  );
  const projectMap = new Map<string, string>();
  if (projectIds.length > 0) {
    const projRows = await db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(inArray(projects.id, projectIds));
    for (const pr of projRows) {
      projectMap.set(pr.id, pr.name);
    }
  }

  return {
    ...row,
    interestedPlots: plotRows,
    heldUnits: activeHoldRows.map((h) => {
      const projId = h.plotProjectId ?? h.parcelProjectId ?? "";
      return {
        holdId: h.holdId,
        assetType: h.assetType as "plot" | "parcel",
        assetId: (h.plotId ?? h.parcelId)!,
        unitCode: h.plotNumber ?? h.parcelCode ?? "Unit",
        projectId: projId,
        projectName: projectMap.get(projId) ?? "Project",
        areaSqft: h.plotAreaSqft ?? h.parcelAreaSqft ?? 0,
        totalPriceInr: h.plotTotalPriceInr ?? h.parcelTotalPriceInr ?? 0,
        expiresAt: h.expiresAt,
        heldByUserId: h.heldByUserId,
      };
    }),
    tasks: taskRows,
    events: eventRows,
    consent: consentRow ?? null,
  };
}

export async function getRevealQuotaStatus(userId: string, orgId: string | null) {
  const db = getDb();
  const [limitSetting] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(
      and(
        orgId ? eq(settings.orgId, orgId) : undefined,
        eq(settings.key, "daily_reveal_limit"),
      ),
    )
    .limit(1);

  const configuredLimit =
    limitSetting &&
    typeof limitSetting.value === "object" &&
    limitSetting.value !== null &&
    "limit" in limitSetting.value &&
    typeof (limitSetting.value as { limit: unknown }).limit === "number"
      ? (limitSetting.value as { limit: number }).limit
      : 25;

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [usedRow] = await db
    .select({ value: count() })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.actorUserId, userId),
        eq(auditLogs.action, "reveal"),
        gte(auditLogs.createdAt, startOfDay),
      ),
    );

  const usedToday = Number(usedRow?.value ?? 0);
  return {
    usedToday,
    dailyLimit: configuredLimit,
    remainingToday: Math.max(0, configuredLimit - usedToday),
  };
}

export async function listUserSavedViews(userId: string, orgId: string | null) {
  const db = getDb();
  return db
    .select()
    .from(savedViews)
    .where(
      and(
        orgId ? eq(savedViews.orgId, orgId) : undefined,
        eq(savedViews.entityType, "leads"),
        or(eq(savedViews.userId, userId), eq(savedViews.isShared, true)),
      ),
    )
    .orderBy(desc(savedViews.isShared), asc(savedViews.name));
}

export async function createSavedViewRow(params: {
  orgId: string;
  userId: string;
  name: string;
  isShared: boolean;
  filtersJson: Record<string, unknown>;
  columnsJson: string[];
  sortJson: { sortBy: string; sortDir: "asc" | "desc" };
}) {
  const db = getDb();
  const [created] = await db
    .insert(savedViews)
    .values({
      orgId: params.orgId,
      userId: params.userId,
      entityType: "leads",
      name: params.name,
      isShared: params.isShared,
      filtersJson: params.filtersJson,
      columnsJson: params.columnsJson,
      sortJson: params.sortJson,
    })
    .returning();
  return created!;
}

export async function deleteSavedViewRow(
  viewId: string,
  userId: string,
  orgId: string,
) {
  const db = getDb();
  const [deleted] = await db
    .delete(savedViews)
    .where(
      and(
        eq(savedViews.id, viewId),
        eq(savedViews.orgId, orgId),
        eq(savedViews.userId, userId),
      ),
    )
    .returning({ id: savedViews.id });
  return Boolean(deleted);
}

export async function countLeadsSince(params: {
  orgId: string;
  since: Date;
  ownerOnlyUserId?: string;
}): Promise<number> {
  const db = getDb();
  const conditions: SQL[] = [
    eq(leads.orgId, params.orgId),
    gt(leads.createdAt, params.since),
  ];
  if (params.ownerOnlyUserId) {
    conditions.push(eq(leads.ownerId, params.ownerOnlyUserId));
  }
  const [row] = await db
    .select({ value: count() })
    .from(leads)
    .where(and(...conditions));
  return Number(row?.value ?? 0);
}
