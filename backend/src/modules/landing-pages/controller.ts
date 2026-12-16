import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  createLandingPageBodySchema,
  landingPageIdParamsSchema,
  updateLandingPageBodySchema,
  updatePublicLandingSettingsBodySchema,
} from "./schemas.js";
import {
  createLandingPageService,
  getAuthenticatedLandingPreviewService,
  getLandingPageDetailService,
  getPublicLandingSettingsService,
  listLandingPagesService,
  publishLandingPageService,
  unpublishLandingPageService,
  updateLandingPageService,
  updatePublicLandingSettingsService,
} from "./service.js";

export async function handleListLandingPages(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listLandingPagesService(session.user));
}

export async function handleGetLandingPageDetail(
  request: FastifyRequest<{ Params: z.infer<typeof landingPageIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await getLandingPageDetailService(session.user, request.params.id));
}

export async function handleGetLandingPagePreview(
  request: FastifyRequest<{ Params: z.infer<typeof landingPageIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await getAuthenticatedLandingPreviewService(session.user, request.params.id),
    );
}

export async function handleCreateLandingPage(
  request: FastifyRequest<{ Body: z.infer<typeof createLandingPageBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await createLandingPageService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleUpdateLandingPage(
  request: FastifyRequest<{
    Params: z.infer<typeof landingPageIdParamsSchema>;
    Body: z.infer<typeof updateLandingPageBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateLandingPageService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handlePublishLandingPage(
  request: FastifyRequest<{ Params: z.infer<typeof landingPageIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await publishLandingPageService(
        session.user,
        request.params.id,
        getClientIp(request),
      ),
    );
}

export async function handleUnpublishLandingPage(
  request: FastifyRequest<{ Params: z.infer<typeof landingPageIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await unpublishLandingPageService(
        session.user,
        request.params.id,
        getClientIp(request),
      ),
    );
}

export async function handleGetPublicLandingSettings(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await getPublicLandingSettingsService(session.user));
}

export async function handleUpdatePublicLandingSettings(
  request: FastifyRequest<{
    Body: z.infer<typeof updatePublicLandingSettingsBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updatePublicLandingSettingsService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}
