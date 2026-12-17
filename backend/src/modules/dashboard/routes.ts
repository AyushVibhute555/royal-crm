import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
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
        querystring: z.object({
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        }),
        response: {
          200: dashboardOverviewSchema,
        },
      },
    },
    handleGetDashboardOverview,
  );
}
