import type { FastifyReply, FastifyRequest } from "fastify";
import { requireRoles } from "../../middleware/session.js";
import { findRecentAuditLogs } from "./repository.js";

export async function handleListAuditLogs(
  request: FastifyRequest<{ Querystring: { limit: number } }>,
  reply: FastifyReply,
) {
  const session = await requireRoles(request, ["owner_admin", "manager"]);
  const items = await findRecentAuditLogs({
    orgId: session.user.orgId,
    limit: request.query.limit,
  });
  return reply.status(200).send({ items });
}
