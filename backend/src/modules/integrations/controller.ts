import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  eventIdParamsSchema,
  listIntegrationEventsQuerySchema,
  simulateBatchBodySchema,
  simulateLinkedinLeadBodySchema,
  simulateMetaLeadBodySchema,
  simulateWhatsappWebhookBodySchema,
  testConnectionBodySchema,
  updateCapiMappingBodySchema,
  updateRetentionBodySchema,
} from "./schemas.js";
import {
  getCapiOverviewService,
  getIntegrationsStatusService,
  listIntegrationEventsService,
  replayIntegrationEventService,
  revealMetaVerifyTokenService,
  simulateBatchService,
  simulateLinkedinLeadService,
  simulateMetaLeadService,
  testConnectionService,
  updateCapiMappingService,
  updateRetentionService,
} from "./service.js";
import {
  revealWhatsappVerifyTokenService,
  simulateWhatsappWebhookService,
} from "./whatsapp-simulator.js";

export async function handleGetIntegrationsStatus(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await getIntegrationsStatusService(session.user));
}

export async function handleRevealMetaVerifyToken(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await revealMetaVerifyTokenService(session.user, getClientIp(request)),
    );
}

export async function handleListIntegrationEvents(
  request: FastifyRequest<{
    Querystring: z.infer<typeof listIntegrationEventsQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await listIntegrationEventsService(session.user, request.query));
}

export async function handleReplayIntegrationEvent(
  request: FastifyRequest<{ Params: z.infer<typeof eventIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await replayIntegrationEventService(
        session.user,
        request.params.id,
        getClientIp(request),
      ),
    );
}

export async function handleGetCapiOverview(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await getCapiOverviewService(session.user));
}

export async function handleUpdateCapiMapping(
  request: FastifyRequest<{
    Body: z.infer<typeof updateCapiMappingBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateCapiMappingService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleUpdateRetention(
  request: FastifyRequest<{ Body: z.infer<typeof updateRetentionBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateRetentionService(
        session.user,
        request.body.days,
        getClientIp(request),
      ),
    );
}

export async function handleSimulateMetaLead(
  request: FastifyRequest<{ Body: z.infer<typeof simulateMetaLeadBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await simulateMetaLeadService(
        request.server,
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleSimulateLinkedinLead(
  request: FastifyRequest<{
    Body: z.infer<typeof simulateLinkedinLeadBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await simulateLinkedinLeadService(
        request.server,
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleSimulateBatch(
  request: FastifyRequest<{ Body: z.infer<typeof simulateBatchBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await simulateBatchService(
        request.server,
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleTestConnection(
  request: FastifyRequest<{ Body: z.infer<typeof testConnectionBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await testConnectionService(
        request.server,
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleRevealWhatsappVerifyToken(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await revealWhatsappVerifyTokenService(
        session.user,
        getClientIp(request),
      ),
    );
}

export async function handleSimulateWhatsappWebhook(
  request: FastifyRequest<{
    Body: z.infer<typeof simulateWhatsappWebhookBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await simulateWhatsappWebhookService(
        request.server,
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}
