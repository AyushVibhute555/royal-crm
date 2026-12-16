import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { AuthorizationError } from "../../middleware/authz.js";
import { requireSession } from "../../middleware/session.js";
import type {
  adSpendConfirmBodySchema,
  campaignIdParamsSchema,
  createCampaignBodySchema,
  createCreativeBodySchema,
  performanceQuerySchema,
  updateCampaignBodySchema,
} from "./schemas.js";
import {
  confirmAdSpendImportService,
  createCampaignService,
  createCreativeService,
  getCampaignDetailService,
  getCampaignPerformanceService,
  listCampaignsService,
  previewAdSpendImportService,
  syncMockAdSpendService,
  updateCampaignService,
} from "./service.js";

export async function handleListCampaigns(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listCampaignsService(session.user));
}

export async function handleGetCampaignDetail(
  request: FastifyRequest<{ Params: z.infer<typeof campaignIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await getCampaignDetailService(session.user, request.params.campaignId));
}

export async function handleCreateCampaign(
  request: FastifyRequest<{ Body: z.infer<typeof createCampaignBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await createCampaignService(
    session.user,
    request.body,
    getClientIp(request),
  );
  return reply.status(201).send(res);
}

export async function handleUpdateCampaign(
  request: FastifyRequest<{
    Params: z.infer<typeof campaignIdParamsSchema>;
    Body: z.infer<typeof updateCampaignBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await updateCampaignService(
    session.user,
    request.params.campaignId,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(res);
}

export async function handleCreateCreative(
  request: FastifyRequest<{
    Params: z.infer<typeof campaignIdParamsSchema>;
    Body: z.infer<typeof createCreativeBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await createCreativeService(
    session.user,
    request.params.campaignId,
    request.body,
  );
  return reply.status(201).send(res);
}

export async function handleGetCampaignPerformance(
  request: FastifyRequest<{ Querystring: z.infer<typeof performanceQuerySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await getCampaignPerformanceService(session.user, request.query);
  return reply.status(200).send(res);
}

export async function handlePreviewAdSpendCsv(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const file = await request.file();
  if (!file) {
    throw new AuthorizationError("No CSV file uploaded", 400);
  }
  const buffer = await file.toBuffer();
  const res = await previewAdSpendImportService(session.user, {
    buffer,
    filename: file.filename,
    mimetype: file.mimetype,
  });
  return reply.status(200).send(res);
}

export async function handleConfirmAdSpendCsv(
  request: FastifyRequest<{ Body: z.infer<typeof adSpendConfirmBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await confirmAdSpendImportService(
    session.user,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(res);
}

export async function handleSyncMockAdSpend(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await syncMockAdSpendService(session.user, getClientIp(request));
  return reply.status(200).send(res);
}
