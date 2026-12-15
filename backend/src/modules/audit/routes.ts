import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleListAuditLogs } from "./controller.js";
import {
  listAuditLogsQuerySchema,
  listAuditLogsResponseSchema,
} from "./schemas.js";

export async function registerAuditRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/audit-logs",
    {
      schema: {
        tags: ["Security"],
        summary: "List append-only audit log events (Owner / Manager only)",
        querystring: listAuditLogsQuerySchema,
        response: {
          200: listAuditLogsResponseSchema,
        },
      },
    },
    handleListAuditLogs,
  );
}
