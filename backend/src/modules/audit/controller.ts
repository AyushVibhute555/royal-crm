import type { FastifyReply, FastifyRequest } from "fastify";
import { requireRoles } from "../../middleware/session.js";
import { findRecentAuditLogs } from "./repository.js";

export async function handleListAuditLogs(
  request: FastifyRequest<{ Querystring: {
    page: number;
    limit: number;
    actorId?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    startDate?: string;
    endDate?: string;
  } }>,
  reply: FastifyReply,
) {
  const session = await requireRoles(request, ["owner_admin", "manager"]);
  const result = await findRecentAuditLogs({
    orgId: session.user.orgId,
    page: request.query.page,
    limit: request.query.limit,
    actorId: request.query.actorId,
    action: request.query.action,
    targetType: request.query.targetType,
    targetId: request.query.targetId,
    startDate: request.query.startDate,
    endDate: request.query.endDate,
  });
  return reply.status(200).send({
    ...result,
    page: request.query.page,
    limit: request.query.limit,
    appendOnly: true,
  });
}
