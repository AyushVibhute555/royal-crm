import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleCronTick } from "./controller.js";
import { cronTickResponseSchema } from "./schemas.js";

export async function registerCronRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/api/cron/tick",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        tags: ["Scheduler"],
        summary: "Run idempotent scheduler tick (protected by CRON_SECRET)",
        response: { 200: cronTickResponseSchema },
      },
    },
    handleCronTick,
  );
}
