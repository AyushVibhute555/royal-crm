import { and, count, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { users } from "../../db/schema/auth.js";
import {
  adSpendDaily,
  bookings,
  campaigns,
  leads,
  leadEvents,
  plots,
  projects,
  siteVisits,
  tasks,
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

export async function fetchDashboardAnalytics(params: {
  orgId: string | null;
  ownerOnlyUserId?: string;
  start: Date;
  end: Date;
}) {
  const db = getDb();
  const orgCond = params.orgId ? eq(leads.orgId, params.orgId) : undefined;
  const leadWhere = and(
    orgCond,
    gte(leads.createdAt, params.start),
    lte(leads.createdAt, params.end),
    params.ownerOnlyUserId ? eq(leads.ownerId, params.ownerOnlyUserId) : undefined,
  );

  const leadRows = await db
    .select({
      id: leads.id,
      ownerId: leads.ownerId,
      campaignId: leads.campaignId,
      source: leads.source,
      stage: leads.stage,
      locality: leads.locality,
      firstResponseAt: leads.firstResponseAt,
      createdAt: leads.createdAt,
      lastActivityAt: leads.lastActivityAt,
    })
    .from(leads)
    .where(leadWhere);

  const leadIds = leadRows.map((row) => row.id);
  const [campaignRows, spendRows, visitRows, bookingRows, eventRows, taskRows, expiringHoldRows, userRows] =
    await Promise.all([
      db.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(params.orgId ? eq(campaigns.orgId, params.orgId) : undefined),
      db.select({ campaignId: adSpendDaily.campaignId, spendPaise: adSpendDaily.spendPaise, spendDate: adSpendDaily.spendDate }).from(adSpendDaily).where(params.orgId ? eq(adSpendDaily.orgId, params.orgId) : undefined),
      db.select({ id: siteVisits.id, leadId: siteVisits.leadId, assignedToId: siteVisits.assignedToId, scheduledAt: siteVisits.scheduledAt, outcome: siteVisits.outcome }).from(siteVisits).where(params.ownerOnlyUserId ? eq(siteVisits.assignedToId, params.ownerOnlyUserId) : undefined),
      db.select({ id: bookings.id, leadId: bookings.leadId, bookedById: bookings.bookedById }).from(bookings).where(params.ownerOnlyUserId ? eq(bookings.bookedById, params.ownerOnlyUserId) : undefined),
      db.select({ id: leadEvents.id, eventType: leadEvents.eventType, summary: leadEvents.summary, createdAt: leadEvents.createdAt }).from(leadEvents).where(params.orgId ? eq(leadEvents.orgId, params.orgId) : undefined).orderBy(sql`${leadEvents.createdAt} desc`).limit(12),
      db.select({ id: tasks.id, dueAt: tasks.dueAt, status: tasks.status }).from(tasks).where(params.orgId ? eq(tasks.orgId, params.orgId) : undefined),
      db.select({ id: plots.id }).from(plots).where(and(params.orgId ? eq(plots.orgId, params.orgId) : undefined, eq(plots.status, "hold"))),
      db.select({ id: users.id, name: users.name }).from(users),
    ]);

  const leadIdSet = new Set(leadIds);
  const scopedVisits = visitRows.filter((row) => leadIdSet.has(row.leadId));
  const scopedBookings = bookingRows.filter((row) => leadIdSet.has(row.leadId));
  const campaignById = new Map(campaignRows.map((row) => [row.id, row.name]));

  const dayMap = new Map<string, { date: string; meta: number; linkedin: number; landing_page: number; referral: number; offline: number; other: number }>();
  for (const lead of leadRows) {
    const date = lead.createdAt.toISOString().slice(0, 10);
    const row = dayMap.get(date) ?? { date, meta: 0, linkedin: 0, landing_page: 0, referral: 0, offline: 0, other: 0 };
    if (lead.source === "landing_page") row.landing_page += 1;
    else if (lead.source === "whatsapp") row.meta += 1;
    else if (lead.source === "linkedin") row.linkedin += 1;
    else if (lead.source === "referral") row.referral += 1;
    else if (lead.source === "offline") row.offline += 1;
    else row.other += 1;
    dayMap.set(date, row);
  }

  const stages = ["new", "contacted", "qualified", "visit_scheduled", "visited", "negotiation", "booked"];
  const stageCounts = new Map(stages.map((stage) => [stage, 0]));
  for (const lead of leadRows) {
    if (stageCounts.has(lead.stage)) stageCounts.set(lead.stage, (stageCounts.get(lead.stage) ?? 0) + 1);
  }
  let previous = leadRows.length;
  const funnel = stages.map((stage) => {
    const countValue = stageCounts.get(stage) ?? 0;
    const conversionPct = previous > 0 ? Math.round((countValue / previous) * 100) : null;
    previous = countValue;
    return { stage: stage.replaceAll("_", " "), count: countValue, conversionPct };
  });

  const sourceMap = new Map<string, number>();
  for (const lead of leadRows) sourceMap.set(lead.source, (sourceMap.get(lead.source) ?? 0) + 1);

  const histogram = [
    { bucket: "<15m", count: 0 },
    { bucket: "15-60m", count: 0 },
    { bucket: "1-4h", count: 0 },
    { bucket: "4-24h", count: 0 },
    { bucket: ">24h", count: 0 },
  ];
  let responseTotal = 0;
  let responseCount = 0;
  for (const lead of leadRows) {
    if (!lead.firstResponseAt) continue;
    const minutes = Math.max(0, (lead.firstResponseAt.getTime() - lead.createdAt.getTime()) / 60000);
    responseTotal += minutes;
    responseCount += 1;
    if (minutes < 15) histogram[0]!.count += 1;
    else if (minutes < 60) histogram[1]!.count += 1;
    else if (minutes < 240) histogram[2]!.count += 1;
    else if (minutes < 1440) histogram[3]!.count += 1;
    else histogram[4]!.count += 1;
  }

  const localityMap = new Map<string, number>();
  for (const lead of leadRows) {
    if (lead.locality) localityMap.set(lead.locality, (localityMap.get(lead.locality) ?? 0) + 1);
  }

  const campaignStats = new Map<string, { spendInr: number; leads: number; visits: number; trend: number[] }>();
  for (const campaign of campaignRows) campaignStats.set(campaign.id, { spendInr: 0, leads: 0, visits: 0, trend: [] });
  for (const spend of spendRows) {
    const stat = campaignStats.get(spend.campaignId);
    if (stat) stat.spendInr += Math.round(spend.spendPaise / 100);
  }
  for (const lead of leadRows) if (lead.campaignId) {
    const stat = campaignStats.get(lead.campaignId);
    if (stat) stat.leads += 1;
  }
  for (const visit of scopedVisits) {
    const lead = leadRows.find((item) => item.id === visit.leadId);
    if (lead?.campaignId) {
      const stat = campaignStats.get(lead.campaignId);
      if (stat) stat.visits += 1;
    }
  }
  const topCampaigns = [...campaignStats.entries()].map(([id, stat]) => ({
    id,
    name: campaignById.get(id) ?? "Campaign",
    spendInr: stat.spendInr,
    leads: stat.leads,
    visits: stat.visits,
    costPerVisitInr: stat.visits > 0 ? Math.round(stat.spendInr / stat.visits) : null,
    trend: stat.trend,
  })).sort((a, b) => b.spendInr - a.spendInr).slice(0, 8);

  const agentMap = new Map<string, { leads: typeof leadRows; visited: number; bookings: number; responseMinutes: number[] }>();
  for (const lead of leadRows) {
    if (!lead.ownerId) continue;
    const item = agentMap.get(lead.ownerId) ?? { leads: [], visited: 0, bookings: 0, responseMinutes: [] };
    item.leads.push(lead);
    if (lead.firstResponseAt) item.responseMinutes.push(Math.max(0, (lead.firstResponseAt.getTime() - lead.createdAt.getTime()) / 60000));
    agentMap.set(lead.ownerId, item);
  }
  for (const visit of scopedVisits) if (visit.assignedToId) {
    const item = agentMap.get(visit.assignedToId);
    if (item && visit.outcome === "attended") item.visited += 1;
  }
  for (const booking of scopedBookings) if (booking.bookedById) {
    const item = agentMap.get(booking.bookedById);
    if (item) item.bookings += 1;
  }
  const agentNames = new Map(userRows.map((row) => [row.id, row.name]));
  const agentLeaderboard = [...agentMap.entries()].map(([agentId, item]) => {
    const contacted = item.leads.filter((lead) => lead.firstResponseAt).length;
    const avgResponse = item.responseMinutes.length > 0 ? item.responseMinutes.reduce((a, b) => a + b, 0) / item.responseMinutes.length : null;
    return {
      agentId,
      name: agentNames.get(agentId) ?? "Advisor",
      leads: item.leads.length,
      contactedPct: item.leads.length > 0 ? Math.round((contacted / item.leads.length) * 100) : 0,
      visitsAttended: item.visited,
      bookings: item.bookings,
      avgResponseMinutes: avgResponse === null ? null : Math.round(avgResponse),
    };
  }).sort((a, b) => b.bookings - a.bookings || b.leads - a.leads).slice(0, 10);

  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const overdueTasks = taskRows.filter((task) => task.status === "open" && task.dueAt < now).length;
  const todaysVisits = scopedVisits.filter((visit) => visit.scheduledAt >= todayStart && visit.scheduledAt <= todayEnd).length;

  const totalSpendInr = spendRows.reduce((sum, row) => sum + Math.round(row.spendPaise / 100), 0);

  return {
    kpis: {
      contactedPct: leadRows.length > 0 ? Math.round((leadRows.filter((lead) => lead.firstResponseAt).length / leadRows.length) * 100) : 0,
      avgFirstResponseMinutes: responseCount > 0 ? Math.round(responseTotal / responseCount) : null,
      visitsScheduled: scopedVisits.filter((visit) => visit.outcome === "scheduled").length,
      visitsCompleted: scopedVisits.filter((visit) => visit.outcome === "attended").length,
      costPerLeadInr: leadRows.length > 0 ? Math.round(totalSpendInr / leadRows.length) : null,
      costPerVisitInr: scopedVisits.length > 0 ? Math.round(totalSpendInr / scopedVisits.length) : null,
    },
    leadsOverTime: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    funnel,
    sourceSplit: [...sourceMap.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
    responseHistogram: histogram,
    topCampaigns,
    localityDemand: [...localityMap.entries()].map(([locality, count]) => ({ locality, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    agentLeaderboard,
    alerts: {
      untouchedSla: leadRows.filter((lead) => lead.lastActivityAt < now && !lead.firstResponseAt).length,
      overdueTasks,
      todaysVisits,
      expiringHolds: expiringHoldRows.length,
    },
    activity: eventRows.map((event) => ({
      id: event.id,
      type: event.eventType,
      summary: event.summary,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}
