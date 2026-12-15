import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSession } from "../../middleware/session.js";
import { listScopedLeads } from "./service.js";

export async function handleListLeads(
  request: FastifyRequest<{ Querystring: { limit: number } }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await listScopedLeads(session.user, request.query.limit);
  return reply.status(200).send(result);
}
