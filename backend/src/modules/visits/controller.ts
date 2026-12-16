import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  createVisitBodySchema,
  createVisitFeedbackBodySchema,
  listVisitsQuerySchema,
  updateVisitOutcomeBodySchema,
  visitIdParamsSchema,
  visitLeadIdParamsSchema,
} from "./schemas.js";
import {
  createVisitService,
  listLeadVisitsService,
  listVisitsService,
  submitVisitFeedbackService,
  updateVisitOutcomeService,
} from "./service.js";

export async function handleListVisits(
  request: FastifyRequest<{ Querystring: z.infer<typeof listVisitsQuerySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listVisitsService(session.user, request.query));
}

export async function handleListLeadVisits(
  request: FastifyRequest<{ Params: z.infer<typeof visitLeadIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await listLeadVisitsService(session.user, request.params.leadId));
}

export async function handleCreateVisit(
  request: FastifyRequest<{ Body: z.infer<typeof createVisitBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await createVisitService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleUpdateVisitOutcome(
  request: FastifyRequest<{
    Params: z.infer<typeof visitIdParamsSchema>;
    Body: z.infer<typeof updateVisitOutcomeBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateVisitOutcomeService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleSubmitVisitFeedback(
  request: FastifyRequest<{
    Params: z.infer<typeof visitIdParamsSchema>;
    Body: z.infer<typeof createVisitFeedbackBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await submitVisitFeedbackService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}
