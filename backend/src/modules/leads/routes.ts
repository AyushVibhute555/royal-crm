import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleListLeads } from "./controller.js";
import { listLeadsQuerySchema, listLeadsResponseSchema } from "./schemas.js";

export async function registerLeadsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/leads",
    {
      schema: {
        tags: ["Leads"],
        summary: "List role-scoped leads with server-side contact masking",
        querystring: listLeadsQuerySchema,
        response: {
          200: listLeadsResponseSchema,
        },
      },
    },
    handleListLeads,
  );
}
