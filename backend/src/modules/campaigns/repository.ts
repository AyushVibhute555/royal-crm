import { sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  addDaysDateString,
  getDateStringIST,
} from "../bookings/pricing-schedule.js";
import { computeCostPerUnitPaise } from "./utm-builder.js";

export interface PerformanceQueryFilter {
  orgId: string;
  dateFrom?: string;
  dateTo?: string;
  projectId?: string;
  campaignId?: string;
}

export async function queryCampaignPerformanceSql(filter: PerformanceQueryFilter) {
  const db = getDb();
  const todayIST = getDateStringIST(new Date());
  const dateTo = filter.dateTo ?? todayIST;
  const dateFrom = filter.dateFrom ?? addDaysDateString(todayIST, -29);

  const startTsIso = `${dateFrom}T00:00:00+05:30`;
  const endTsIso = `${addDaysDateString(dateTo, 1)}T00:00:00+05:30`;

  const campaignProjectFilter = filter.projectId
    ? sql`AND c.project_id = ${filter.projectId}`
    : sql``;
  const campaignIdFilter = filter.campaignId
    ? sql`AND c.id = ${filter.campaignId}`
    : sql``;
  const leadFilter = sql`
    ${filter.projectId ? sql`AND l.project_id = ${filter.projectId}` : sql``}
    ${filter.campaignId ? sql`AND l.campaign_id = ${filter.campaignId}` : sql``}
  `;

  const spendByCampRes = await db.execute<{
    campaign_id: string;
    campaign_name: string;
    utm_key: string;
    channel: string;
    spend_paise: string;
    impressions: string;
    clicks: string;
  }>(sql`
    SELECT
      c.id AS campaign_id,
      c.name AS campaign_name,
      c.utm_key,
      c.channel::text AS channel,
      COALESCE(SUM(a.spend_paise), 0)::bigint AS spend_paise,
      COALESCE(SUM(a.impressions), 0)::bigint AS impressions,
      COALESCE(SUM(a.clicks), 0)::bigint AS clicks
    FROM campaigns c
    LEFT JOIN ad_spend_daily a
      ON a.campaign_id = c.id
      AND a.org_id = ${filter.orgId}
      AND a.spend_date >= ${dateFrom}::date
      AND a.spend_date <= ${dateTo}::date
    WHERE c.org_id = ${filter.orgId}
      ${campaignProjectFilter}
      ${campaignIdFilter}
    GROUP BY c.id, c.name, c.utm_key, c.channel
    ORDER BY spend_paise DESC, c.name ASC
  `);

  const funnelByCampRes = await db.execute<{
    campaign_id: string;
    leads_count: string;
    qualified_count: string;
    visits_count: string;
    bookings_count: string;
  }>(sql`
    SELECT
      l.campaign_id,
      COUNT(DISTINCT l.id)::bigint AS leads_count,
      COUNT(DISTINCT l.id) FILTER (
        WHERE l.stage IN ('qualified', 'visit_scheduled', 'visited', 'negotiation', 'booked')
      )::bigint AS qualified_count,
      COUNT(DISTINCT sv.id)::bigint AS visits_count,
      COUNT(DISTINCT bk.id) FILTER (WHERE bk.status = 'confirmed')::bigint AS bookings_count
    FROM leads l
    LEFT JOIN site_visits sv
      ON sv.lead_id = l.id
      AND sv.org_id = ${filter.orgId}
      AND sv.created_at >= ${startTsIso}::timestamptz
      AND sv.created_at < ${endTsIso}::timestamptz
    LEFT JOIN bookings bk
      ON bk.lead_id = l.id
      AND bk.org_id = ${filter.orgId}
      AND bk.booked_at >= ${startTsIso}::timestamptz
      AND bk.booked_at < ${endTsIso}::timestamptz
    WHERE l.org_id = ${filter.orgId}
      AND l.campaign_id IS NOT NULL
      AND l.created_at >= ${startTsIso}::timestamptz
      AND l.created_at < ${endTsIso}::timestamptz
      ${leadFilter}
    GROUP BY l.campaign_id
  `);

  const funnelByCampMap = new Map(
    funnelByCampRes.rows.map((r) => [
      r.campaign_id,
      {
        leads: Number(r.leads_count),
        qualifiedLeads: Number(r.qualified_count),
        visits: Number(r.visits_count),
        bookings: Number(r.bookings_count),
      },
    ]),
  );

  const byCampaign = spendByCampRes.rows.map((r) => {
    const spendPaise = Number(r.spend_paise);
    const f = funnelByCampMap.get(r.campaign_id) ?? {
      leads: 0,
      qualifiedLeads: 0,
      visits: 0,
      bookings: 0,
    };
    return {
      campaignId: r.campaign_id,
      campaignName: r.campaign_name,
      utmKey: r.utm_key,
      channel: r.channel,
      spendPaise,
      impressions: Number(r.impressions),
      clicks: Number(r.clicks),
      leads: f.leads,
      qualifiedLeads: f.qualifiedLeads,
      visits: f.visits,
      bookings: f.bookings,
      cplPaise: computeCostPerUnitPaise(spendPaise, f.leads),
      cpqPaise: computeCostPerUnitPaise(spendPaise, f.qualifiedLeads),
      cpvPaise: computeCostPerUnitPaise(spendPaise, f.visits),
      cpbPaise: computeCostPerUnitPaise(spendPaise, f.bookings),
    };
  });

  const creativeSpendRes = await db.execute<{
    creative_id: string;
    creative_name: string;
    campaign_id: string;
    campaign_name: string;
    spend_paise: string;
    impressions: string;
    clicks: string;
  }>(sql`
    SELECT
      cr.id AS creative_id,
      cr.name AS creative_name,
      c.id AS campaign_id,
      c.name AS campaign_name,
      COALESCE(SUM(a.spend_paise), 0)::bigint AS spend_paise,
      COALESCE(SUM(a.impressions), 0)::bigint AS impressions,
      COALESCE(SUM(a.clicks), 0)::bigint AS clicks
    FROM creatives cr
    INNER JOIN campaigns c ON c.id = cr.campaign_id
    LEFT JOIN ad_spend_daily a
      ON a.creative_id = cr.id
      AND a.org_id = ${filter.orgId}
      AND a.spend_date >= ${dateFrom}::date
      AND a.spend_date <= ${dateTo}::date
    WHERE cr.org_id = ${filter.orgId}
      ${campaignProjectFilter}
      ${campaignIdFilter}
    GROUP BY cr.id, cr.name, c.id, c.name
    ORDER BY spend_paise DESC, cr.name ASC
  `);

  const creativeFunnelRes = await db.execute<{
    creative_id: string;
    leads_count: string;
    qualified_count: string;
    visits_count: string;
    bookings_count: string;
  }>(sql`
    SELECT
      l.creative_id,
      COUNT(DISTINCT l.id)::bigint AS leads_count,
      COUNT(DISTINCT l.id) FILTER (
        WHERE l.stage IN ('qualified', 'visit_scheduled', 'visited', 'negotiation', 'booked')
      )::bigint AS qualified_count,
      COUNT(DISTINCT sv.id)::bigint AS visits_count,
      COUNT(DISTINCT bk.id) FILTER (WHERE bk.status = 'confirmed')::bigint AS bookings_count
    FROM leads l
    LEFT JOIN site_visits sv
      ON sv.lead_id = l.id
      AND sv.org_id = ${filter.orgId}
      AND sv.created_at >= ${startTsIso}::timestamptz
      AND sv.created_at < ${endTsIso}::timestamptz
    LEFT JOIN bookings bk
      ON bk.lead_id = l.id
      AND bk.org_id = ${filter.orgId}
      AND bk.booked_at >= ${startTsIso}::timestamptz
      AND bk.booked_at < ${endTsIso}::timestamptz
    WHERE l.org_id = ${filter.orgId}
      AND l.creative_id IS NOT NULL
      AND l.created_at >= ${startTsIso}::timestamptz
      AND l.created_at < ${endTsIso}::timestamptz
      ${leadFilter}
    GROUP BY l.creative_id
  `);

  const creativeFunnelMap = new Map(
    creativeFunnelRes.rows.map((r) => [
      r.creative_id,
      {
        leads: Number(r.leads_count),
        qualifiedLeads: Number(r.qualified_count),
        visits: Number(r.visits_count),
        bookings: Number(r.bookings_count),
      },
    ]),
  );

  const byCreative = creativeSpendRes.rows.map((r) => {
    const spendPaise = Number(r.spend_paise);
    const f = creativeFunnelMap.get(r.creative_id) ?? {
      leads: 0,
      qualifiedLeads: 0,
      visits: 0,
      bookings: 0,
    };
    return {
      creativeId: r.creative_id,
      creativeName: r.creative_name,
      campaignId: r.campaign_id,
      campaignName: r.campaign_name,
      spendPaise,
      impressions: Number(r.impressions),
      clicks: Number(r.clicks),
      leads: f.leads,
      qualifiedLeads: f.qualifiedLeads,
      visits: f.visits,
      bookings: f.bookings,
      cplPaise: computeCostPerUnitPaise(spendPaise, f.leads),
      cpqPaise: computeCostPerUnitPaise(spendPaise, f.qualifiedLeads),
      cpvPaise: computeCostPerUnitPaise(spendPaise, f.visits),
      cpbPaise: computeCostPerUnitPaise(spendPaise, f.bookings),
    };
  });

  const localityRes = await db.execute<{
    locality_name: string;
    leads_count: string;
    qualified_count: string;
    visits_count: string;
    bookings_count: string;
  }>(sql`
    SELECT
      COALESCE(NULLIF(TRIM(l.locality), ''), 'Unspecified') AS locality_name,
      COUNT(DISTINCT l.id)::bigint AS leads_count,
      COUNT(DISTINCT l.id) FILTER (
        WHERE l.stage IN ('qualified', 'visit_scheduled', 'visited', 'negotiation', 'booked')
      )::bigint AS qualified_count,
      COUNT(DISTINCT sv.id)::bigint AS visits_count,
      COUNT(DISTINCT bk.id) FILTER (WHERE bk.status = 'confirmed')::bigint AS bookings_count
    FROM leads l
    LEFT JOIN site_visits sv
      ON sv.lead_id = l.id
      AND sv.org_id = ${filter.orgId}
      AND sv.created_at >= ${startTsIso}::timestamptz
      AND sv.created_at < ${endTsIso}::timestamptz
    LEFT JOIN bookings bk
      ON bk.lead_id = l.id
      AND bk.org_id = ${filter.orgId}
      AND bk.booked_at >= ${startTsIso}::timestamptz
      AND bk.booked_at < ${endTsIso}::timestamptz
    WHERE l.org_id = ${filter.orgId}
      AND l.created_at >= ${startTsIso}::timestamptz
      AND l.created_at < ${endTsIso}::timestamptz
      ${leadFilter}
    GROUP BY 1
    ORDER BY leads_count DESC, locality_name ASC
    LIMIT 25
  `);

  const byLocality = localityRes.rows.map((r) => ({
    locality: r.locality_name,
    leads: Number(r.leads_count),
    qualifiedLeads: Number(r.qualified_count),
    visits: Number(r.visits_count),
    bookings: Number(r.bookings_count),
  }));

  const totSpend = byCampaign.reduce((s, r) => s + r.spendPaise, 0);
  const totImp = byCampaign.reduce((s, r) => s + r.impressions, 0);
  const totClicks = byCampaign.reduce((s, r) => s + r.clicks, 0);
  const totLeads = byCampaign.reduce((s, r) => s + r.leads, 0);
  const totQual = byCampaign.reduce((s, r) => s + r.qualifiedLeads, 0);
  const totVisits = byCampaign.reduce((s, r) => s + r.visits, 0);
  const totBook = byCampaign.reduce((s, r) => s + r.bookings, 0);

  return {
    dateFrom,
    dateTo,
    totals: {
      spendPaise: totSpend,
      impressions: totImp,
      clicks: totClicks,
      leads: totLeads,
      qualifiedLeads: totQual,
      visits: totVisits,
      bookings: totBook,
      cplPaise: computeCostPerUnitPaise(totSpend, totLeads),
      cpqPaise: computeCostPerUnitPaise(totSpend, totQual),
      cpvPaise: computeCostPerUnitPaise(totSpend, totVisits),
      cpbPaise: computeCostPerUnitPaise(totSpend, totBook),
    },
    byCampaign,
    byCreative,
    byLocality,
  };
}
