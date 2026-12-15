import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleGetDashboardOverview } from "./controller.js";
import { dashboardOverviewSchema } from "./schemas.js";

export async function registerDashboardRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/dashboard/overview",
    {
      schema: {
        tags: ["Dashboard"],
        summary: "Role-scoped executive overview metrics and portfolio summary",
        response: {
          200: dashboardOverviewSchema,
        },
      },
    },
    handleGetDashboardOverview,
  );
}
