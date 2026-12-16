import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import {
  createHoldService,
  extendHoldService,
  releaseHoldService,
} from "./holds.service.js";
import type {
  createHoldBodySchema,
  extendHoldBodySchema,
  holdIdParamsSchema,
  plotIdParamsSchema,
  projectBoardQuerySchema,
  projectIdParamsSchema,
  releaseHoldBodySchema,
  updatePlotPriceBodySchema,
  updateReraBodySchema,
} from "./schemas.js";
import {
  getPlotDetailService,
  getProjectDetailService,
  listProjectsService,
  updatePlotPriceService,
  updateProjectReraService,
} from "./service.js";

export async function handleListProjects(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await listProjectsService(session.user);
  return reply.status(200).send(result);
}

export async function handleGetProjectDetail(
  request: FastifyRequest<{
    Params: z.infer<typeof projectIdParamsSchema>;
    Querystring: z.infer<typeof projectBoardQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getProjectDetailService(
    session.user,
    request.params.projectId,
    request.query,
  );
  return reply.status(200).send(result);
}

export async function handleGetPlotDetail(
  request: FastifyRequest<{ Params: z.infer<typeof plotIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getPlotDetailService(session.user, request.params.plotId);
  return reply.status(200).send(result);
}

export async function handleUpdateProjectRera(
  request: FastifyRequest<{
    Params: z.infer<typeof projectIdParamsSchema>;
    Body: z.infer<typeof updateReraBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await updateProjectReraService(
    session.user,
    request.params.projectId,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleUpdatePlotPrice(
  request: FastifyRequest<{
    Params: z.infer<typeof plotIdParamsSchema>;
    Body: z.infer<typeof updatePlotPriceBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await updatePlotPriceService(
    session.user,
    request.params.plotId,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleCreateHold(
  request: FastifyRequest<{ Body: z.infer<typeof createHoldBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await createHoldService(
    session.user,
    request.body,
    getClientIp(request),
  );
  return reply.status(201).send(result);
}

export async function handleReleaseHold(
  request: FastifyRequest<{
    Params: z.infer<typeof holdIdParamsSchema>;
    Body: z.infer<typeof releaseHoldBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await releaseHoldService(
    session.user,
    request.params.holdId,
    request.body?.reason,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleExtendHold(
  request: FastifyRequest<{
    Params: z.infer<typeof holdIdParamsSchema>;
    Body: z.infer<typeof extendHoldBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await extendHoldService(
    session.user,
    request.params.holdId,
    request.body.hours,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}
