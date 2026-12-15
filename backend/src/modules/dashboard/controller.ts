import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSession } from "../../middleware/session.js";
import { getDashboardOverview } from "./service.js";

export async function handleGetDashboardOverview(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const overview = await getDashboardOverview(session.user);
  return reply.status(200).send(overview);
}
