import { getEnv } from "../../config/env.js";
import {
  getLeadOwnerFilter,
  getRolePermissions,
  type AuthUserContext,
} from "../../middleware/authz.js";
import { fetchDashboardCounts } from "./repository.js";
import type { DashboardOverviewDto } from "./schemas.js";

export async function getDashboardOverview(
  user: AuthUserContext,
): Promise<DashboardOverviewDto> {
  const env = getEnv();
  const perms = getRolePermissions(user.role);
  const ownerScope = getLeadOwnerFilter(user);

  const raw = await fetchDashboardCounts({
    orgId: user.orgId,
    ownerOnlyUserId:
      ownerScope.mode === "owner_only" ? ownerScope.ownerId : undefined,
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
