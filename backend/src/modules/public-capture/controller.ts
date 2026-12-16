import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { AuthorizationError } from "../../middleware/authz.js";
import type {
  publicSlugParamsSchema,
  publicSubmitBodySchema,
} from "./schemas.js";
import {
  getPublishedLandingPageService,
  getPublicLegalService,
  issuePublicFormTokenService,
  submitPublicEnquiryService,
  trackPublicViewService,
} from "./service.js";

export async function handleGetPublishedLandingPage(
  request: FastifyRequest<{ Params: z.infer<typeof publicSlugParamsSchema> }>,
  reply: FastifyReply,
) {
  const result = await getPublishedLandingPageService(request.params.slug);
  return reply
    .header("Cache-Control", "public, max-age=60, s-maxage=60")
    .status(200)
    .send(result);
}

export async function handleIssuePublicFormToken(
  request: FastifyRequest<{ Params: z.infer<typeof publicSlugParamsSchema> }>,
  reply: FastifyReply,
) {
  const result = await issuePublicFormTokenService(request.params.slug);
  return reply
    .header("Cache-Control", "no-store")
    .status(200)
    .send(result);
}

export async function handleTrackPublicView(
  request: FastifyRequest<{ Params: z.infer<typeof publicSlugParamsSchema> }>,
  reply: FastifyReply,
) {
  const ua =
    typeof request.headers["user-agent"] === "string"
      ? request.headers["user-agent"]
      : undefined;
  const result = await trackPublicViewService(request.params.slug, ua);
  return reply
    .header("Cache-Control", "no-store")
    .status(200)
    .send(result);
}

export async function handleSubmitPublicEnquiry(
  request: FastifyRequest<{
    Params: z.infer<typeof publicSlugParamsSchema>;
    Body: z.infer<typeof publicSubmitBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const ua =
    typeof request.headers["user-agent"] === "string"
      ? request.headers["user-agent"]
      : undefined;
  const result = await submitPublicEnquiryService({
    slug: request.params.slug,
    body: request.body,
    clientIp: request.ip,
    userAgent: ua,
  });
  return reply
    .header("Cache-Control", "no-store")
    .status(200)
    .send(result);
}

export async function handleGetPublicLegal(
  _request: FastifyRequest,
  reply: FastifyReply,
) {
  const result = await getPublicLegalService();
  return reply
    .header("Cache-Control", "public, max-age=60")
    .status(200)
    .send(result);
}

export async function handleDemoClientIp(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const env = getEnv();
  if (!env.DEMO_MODE) {
    throw new AuthorizationError("Demo diagnostic endpoint is disabled", 403);
  }
  return reply
    .header("Cache-Control", "no-store")
    .status(200)
    .send({
      clientIp: request.ip,
      trustedProxyHops: env.TRUSTED_PROXY_HOPS,
      xForwardedForPresent: Boolean(request.headers["x-forwarded-for"]),
    });
}
