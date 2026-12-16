import { and, count, eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  adSpendDaily,
  bookings,
  campaigns,
  leads,
  plots,
  projects,
  siteVisits,
} from "../../db/schema/index.js";

export async function fetchDashboardCounts(params: {
  orgId: string | null;
  ownerOnlyUserId?: string;
}) {
  const db = getDb();
  const orgCond = params.orgId ? eq(leads.orgId, params.orgId) : undefined;
  const leadWhere = params.ownerOnlyUserId
    ? and(orgCond, eq(leads.ownerId, params.ownerOnlyUserId))
    : orgCond;

  const [leadCountRow] = await db
    .select({ value: count() })
    .from(leads)
    .where(leadWhere);

  const [visitCountRow] = await db
    .select({ value: count() })
    .from(siteVisits)
    .where(
      params.ownerOnlyUserId
        ? eq(siteVisits.assignedToId, params.ownerOnlyUserId)
        : undefined,
    );

  const [holdPlotsRow] = await db
    .select({ value: count() })
    .from(plots)
    .where(eq(plots.status, "hold"));

  const [bookingSumRow] = await db
    .select({
      total: sql<string>`coalesce(sum(${bookings.agreedPriceInr}), 0)`,
      cnt: count(),
    })
    .from(bookings)
    .where(
      params.ownerOnlyUserId
        ? eq(bookings.bookedById, params.ownerOnlyUserId)
        : undefined,
    );

  const [campaignCountRow] = await db
    .select({ value: count() })
    .from(campaigns);

  const [spendSumRow] = await db
    .select({
      totalPaise: sql<string>`coalesce(sum(${adSpendDaily.spendPaise}), 0)`,
    })
    .from(adSpendDaily);

  const projectRows = await db
    .select({
      id: projects.id,
      name: projects.name,
      city: projects.city,
      locality: projects.locality,
      projectType: projects.projectType,
      reraStatus: projects.reraStatus,
      reraNumber: projects.reraNumber,
    })
    .from(projects);

  return {
    totalLeads: Number(leadCountRow?.value ?? 0),
    totalVisits: Number(visitCountRow?.value ?? 0),
    activeHolds: Number(holdPlotsRow?.value ?? 0),
    bookedRevenueInr: Number(bookingSumRow?.total ?? 0),
    bookedCount: Number(bookingSumRow?.cnt ?? 0),
    activeCampaigns: Number(campaignCountRow?.value ?? 0),
    totalAdSpendInr: Math.round(Number(spendSumRow?.totalPaise ?? 0) / 100),
    projects: projectRows,
  };
}
