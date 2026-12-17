import { z } from "zod";
import { userRoleSchema } from "../auth/schemas.js";

export const projectOverviewSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  locality: z.string(),
  projectType: z.enum(["plotted_layout", "farm_land"]),
  reraStatus: z.enum(["registered", "not_applicable"]),
  reraNumber: z.string().nullable(),
});

export const integrationOverviewSchema = z.object({
  name: z.string(),
  mode: z.enum(["Live", "Simulated", "Not connected"]),
});

export const dashboardOverviewSchema = z.object({
  role: userRoleSchema,
  demoMode: z.boolean(),
  scope: z.enum(["all", "own_and_assigned", "aggregates_only"]),
  metrics: z.object({
    totalLeads: z.number(),
    totalVisits: z.number(),
    activeHolds: z.number(),
    bookedRevenueInr: z.number(),
    bookedCount: z.number(),
    activeCampaigns: z.number(),
    totalAdSpendInr: z.number(),
    blendedCplInr: z.number(),
  }),
  period: z.object({
    start: z.string(),
    end: z.string(),
  }),
  kpis: z.object({
    contactedPct: z.number(),
    avgFirstResponseMinutes: z.number().nullable(),
    visitsScheduled: z.number(),
    visitsCompleted: z.number(),
    costPerLeadInr: z.number().nullable(),
    costPerVisitInr: z.number().nullable(),
  }),
  leadsOverTime: z.array(z.object({ date: z.string(), meta: z.number(), linkedin: z.number(), landing_page: z.number(), referral: z.number(), offline: z.number(), other: z.number() })),
  funnel: z.array(z.object({ stage: z.string(), count: z.number(), conversionPct: z.number().nullable() })),
  sourceSplit: z.array(z.object({ source: z.string(), count: z.number() })),
  responseHistogram: z.array(z.object({ bucket: z.string(), count: z.number() })),
  topCampaigns: z.array(z.object({ id: z.string(), name: z.string(), spendInr: z.number(), leads: z.number(), visits: z.number(), costPerVisitInr: z.number().nullable(), trend: z.array(z.number()) })),
  localityDemand: z.array(z.object({ locality: z.string(), count: z.number() })),
  agentLeaderboard: z.array(z.object({ agentId: z.string(), name: z.string(), leads: z.number(), contactedPct: z.number(), visitsAttended: z.number(), bookings: z.number(), avgResponseMinutes: z.number().nullable() })),
  alerts: z.object({
    untouchedSla: z.number(),
    overdueTasks: z.number(),
    todaysVisits: z.number(),
    expiringHolds: z.number(),
  }),
  activity: z.array(z.object({ id: z.string(), type: z.string(), summary: z.string(), createdAt: z.string() })),
  projects: z.array(projectOverviewSchema),
  integrations: z.array(integrationOverviewSchema),
});

export type DashboardOverviewDto = z.infer<typeof dashboardOverviewSchema>;
