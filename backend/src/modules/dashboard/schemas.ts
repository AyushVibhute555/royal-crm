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
  projects: z.array(projectOverviewSchema),
  integrations: z.array(integrationOverviewSchema),
});

export type DashboardOverviewDto = z.infer<typeof dashboardOverviewSchema>;
