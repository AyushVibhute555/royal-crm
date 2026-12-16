import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleGetPipelineBoard } from "./controller.js";
import { pipelineQuerySchema, pipelineResponseSchema } from "./schemas.js";

export async function registerPipelineRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/pipeline",
    {
      schema: {
        tags: ["Pipeline"],
        summary: "Role-scoped Kanban pipeline stages (up to 50 cards per column)",
        querystring: pipelineQuerySchema,
        response: { 200: pipelineResponseSchema },
      },
    },
    handleGetPipelineBoard,
  );
}
