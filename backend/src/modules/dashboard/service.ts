import { getEnv } from "../../config/env.js";
import {
  getLeadOwnerFilter,
  getRolePermissions,
  type AuthUserContext,
} from "../../middleware/authz.js";
import { fetchDashboardAnalytics, fetchDashboardCounts } from "./repository.js";
import type { DashboardOverviewDto } from "./schemas.js";

export async function getDashboardOverview(
  user: AuthUserContext,
  query: { startDate?: string; endDate?: string } = {},
): Promise<DashboardOverviewDto> {
  const env = getEnv();
  const perms = getRolePermissions(user.role);
  const ownerScope = getLeadOwnerFilter(user);

  const raw = await fetchDashboardCounts({
    orgId: user.orgId,
    ownerOnlyUserId:
      ownerScope.mode === "owner_only" ? ownerScope.ownerId : undefined,
  });
  const end = query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : new Date();
  const start = query.startDate
    ? new Date(`${query.startDate}T00:00:00.000Z`)
    : new Date(end.getTime() - 89 * 24 * 60 * 60 * 1000);
  const analytics = await fetchDashboardAnalytics({
    orgId: user.orgId,
    ownerOnlyUserId:
      ownerScope.mode === "owner_only" ? ownerScope.ownerId : undefined,
    start,
    end,
  });

  const blendedCplInr =
    raw.totalLeads > 0 ? Math.round(raw.totalAdSpendInr / raw.totalLeads) : 0;

  return {
    role: user.role,
    demoMode: env.DEMO_MODE,
    scope: perms.leadScope,
    metrics: {
      totalLeads: raw.totalLeads,
      totalVisits: raw.totalVisits,
      activeHolds: raw.activeHolds,
      bookedRevenueInr: raw.bookedRevenueInr,
      bookedCount: raw.bookedCount,
      activeCampaigns: raw.activeCampaigns,
      totalAdSpendInr: raw.totalAdSpendInr,
      blendedCplInr,
    },
    period: {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    },
    ...analytics,
    projects: raw.projects,
    integrations: [
      {
        name: "WhatsApp Cloud API",
        mode: env.WHATSAPP_MODE === "live" ? "Live" : "Simulated",
      },
      {
        name: "Meta Conversions API",
        mode: env.META_CAPI_MODE === "live" ? "Live" : "Simulated",
      },
      {
        name: "Meta Lead Ads",
        mode: "Simulated",
      },
      {
        name: "LinkedIn Lead Gen Forms",
        mode: "Not connected",
      },
    ],
  };
}
