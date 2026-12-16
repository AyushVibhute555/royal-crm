import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { requireSession } from "../../middleware/session.js";
import type { pipelineQuerySchema } from "./schemas.js";
import { getPipelineBoardService } from "./service.js";

export async function handleGetPipelineBoard(
  request: FastifyRequest<{ Querystring: z.infer<typeof pipelineQuerySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getPipelineBoardService(session.user, request.query);
  return reply.status(200).send(result);
}
