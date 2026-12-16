import { and, count, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  contacts,
  leads,
  projects,
  users,
} from "../../db/schema/index.js";
import type { RawLeadRecord } from "../leads/serializers.js";

export interface PipelineFilters {
  orgId: string | null;
  ownerOnlyUserId?: string;
  q?: string;
  source?: string;
  campaignId?: string;
  projectId?: string;
  ownerId?: string;
  tag?: string;
  stage?: string;
  offset: number;
  limit: number;
}

export type PipelineStageKey =
  | "new"
  | "contacted"
  | "qualified"
  | "visit_scheduled"
  | "visited"
  | "negotiation"
  | "booked"
  | "lost";

export const PIPELINE_STAGE_META: Array<{
  stage: PipelineStageKey;
  label: string;
}> = [
  { stage: "new", label: "New" },
  { stage: "contacted", label: "Contacted" },
  { stage: "qualified", label: "Qualified" },
  { stage: "visit_scheduled", label: "Visit Scheduled" },
  { stage: "visited", label: "Visited" },
  { stage: "negotiation", label: "Negotiation" },
  { stage: "booked", label: "Booked" },
  { stage: "lost", label: "Lost" },
];

function buildPipelineWhere(filters: PipelineFilters): SQL[] {
  const cond: SQL[] = [];
  if (filters.orgId) {
    cond.push(eq(leads.orgId, filters.orgId));
  }
  if (filters.ownerOnlyUserId) {
    cond.push(eq(leads.ownerId, filters.ownerOnlyUserId));
  } else if (filters.ownerId === "unassigned") {
    cond.push(isNull(leads.ownerId));
  } else if (filters.ownerId) {
    cond.push(eq(leads.ownerId, filters.ownerId));
  }
  if (filters.source) {
    cond.push(
      eq(leads.source, filters.source as (typeof leads.source.enumValues)[number]),
    );
  }
  if (filters.campaignId) {
    cond.push(eq(leads.campaignId, filters.campaignId));
  }
  if (filters.projectId) {
    cond.push(eq(leads.projectId, filters.projectId));
  }
  if (filters.tag) {
    cond.push(sql`${filters.tag} = ANY(${leads.tags})`);
  }
  if (filters.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim()}%`;
    cond.push(
      or(
        sql`${leads.fullName} ILIKE ${pattern}`,
        sql`${leads.locality} ILIKE ${pattern}`,
        sql`${contacts.primaryPhoneE164} ILIKE ${pattern}`,
        sql`${contacts.email} ILIKE ${pattern}`,
      )!,
    );
  }
  return cond;
}

export async function findPipelineColumn(
  filters: PipelineFilters,
  stage: PipelineStageKey,
): Promise<{
  totalCount: number;
  totalValueInr: number;
  rows: Array<
    RawLeadRecord & {
      firstResponseAt: Date | null;
      slaBreachedAt: Date | null;
    }
  >;
}> {
  const db = getDb();
  const baseCond = buildPipelineWhere(filters);
  const whereClause = and(...baseCond, eq(leads.stage, stage));

  const [agg] = await db
    .select({
      totalCount: count(),
      totalValue: sql<string>`coalesce(sum(coalesce(${leads.budgetMaxInr}, ${leads.budgetMinInr}, 0)), 0)`,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .where(whereClause);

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
      firstResponseAt: leads.firstResponseAt,
      slaBreachedAt: leads.slaBreachedAt,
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
    .orderBy(desc(leads.lastActivityAt), desc(leads.createdAt))
    .limit(filters.limit)
    .offset(filters.offset);

  return {
    totalCount: Number(agg?.totalCount ?? 0),
    totalValueInr: Number(agg?.totalValue ?? 0),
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
      firstResponseAt: row.firstResponseAt,
      slaBreachedAt: row.slaBreachedAt,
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
