import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { handleListAuditLogs } from "./controller.js";
import { z } from "zod";
import { requireRoles } from "../../middleware/session.js";
import { safeFreeTextReason } from "../governance/pii.js";
import { findRecentAuditLogs } from "./repository.js";
import { recordAuditLog } from "./service.js";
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

  typed.post(
    "/api/audit-logs/export",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Security"],
        body: z.object({ reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data") }),
      },
    },
    async (request, reply) => {
      const session = await requireRoles(request, ["owner_admin"]);
      const result = await findRecentAuditLogs({
        orgId: session.user.orgId,
        page: 1,
        limit: 5000,
      });
      const header = ["id","action","actor_role","actor_name","target_type","target_id","reason","created_at"];
      const rows = result.items.slice(0, 5000).map((row) => [
        row.id,
        row.action,
        row.actorRole,
        row.actorName,
        row.targetType,
        row.targetId,
        row.reason,
        row.createdAt,
      ].map((value) => {
        const text = value == null ? "" : String(value);
        const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
        return `"${safe.replaceAll("\"", "\"\"")}"`;
      }).join(","));
      await recordAuditLog({
        orgId: session.user.orgId!,
        actorUserId: session.user.id,
        actorRole: session.user.role,
        action: "export",
        targetType: "audit_logs",
        targetId: null,
        reason: (request.body as { reason: string }).reason,
      });
      return reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("Content-Disposition", 'attachment; filename="audit-logs.csv"')
        .send([header.join(","), ...rows].join("\n"));
    },
  );
}
