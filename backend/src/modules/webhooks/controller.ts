import type { FastifyReply, FastifyRequest } from "fastify";
import { getEnv } from "../../config/env.js";
import { linkedinLeadsAdapter } from "../../integrations/linkedin/index.js";
import {
  LINKEDIN_SIMULATED_SIGNATURE_HEADER,
  verifyLinkedinSimulatedSignature,
} from "../../integrations/linkedin/signature.js";
import { metaLeadsAdapter } from "../../integrations/meta-leads/index.js";
import { verifyMetaHubSignature256 } from "../../integrations/meta-leads/signature.js";
import { whatsappAdapter } from "../../integrations/whatsapp/index.js";
import { ingestSignedWebhookEvent } from "./service.js";

function extractRawBuffer(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  if (typeof body === "string") {
    return Buffer.from(body, "utf8");
  }
  return Buffer.alloc(0);
}

export async function handleWhatsappVerify(
  request: FastifyRequest<{
    Querystring: {
      "hub.mode"?: string;
      "hub.verify_token"?: string;
      "hub.challenge"?: string;
    };
  }>,
  reply: FastifyReply,
) {
  const env = getEnv();
  const mode = request.query["hub.mode"];
  const token = request.query["hub.verify_token"];
  const challenge = request.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    env.WHATSAPP_VERIFY_TOKEN &&
    token === env.WHATSAPP_VERIFY_TOKEN &&
    challenge
  ) {
    return reply.status(200).type("text/plain").send(challenge);
  }

  return reply.status(403).send({
    error: {
      code: "WEBHOOK_VERIFICATION_FAILED",
      message: "Invalid WhatsApp webhook verification token",
      requestId: request.id,
    },
  });
}

export async function handleMetaLeadsVerify(
  request: FastifyRequest<{
    Querystring: {
      "hub.mode"?: string;
      "hub.verify_token"?: string;
      "hub.challenge"?: string;
    };
  }>,
  reply: FastifyReply,
) {
  const env = getEnv();
  const mode = request.query["hub.mode"];
  const token = request.query["hub.verify_token"];
  const challenge = request.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    env.META_LEADS_VERIFY_TOKEN &&
    token === env.META_LEADS_VERIFY_TOKEN &&
    challenge
  ) {
    return reply.status(200).type("text/plain").send(challenge);
  }

  return reply.status(403).send({
    error: {
      code: "WEBHOOK_VERIFICATION_FAILED",
      message: "Invalid Meta Lead Ads verify token",
      requestId: request.id,
    },
  });
}

export async function handleWhatsappWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const env = getEnv();
  const rawBody = extractRawBuffer(request.body);
  const sigHeader = request.headers["x-hub-signature-256"];
  const sig = typeof sigHeader === "string" ? sigHeader : undefined;

  if (!verifyMetaHubSignature256(rawBody, sig, env.META_APP_SECRET)) {
    return reply.status(401).send({
      error: {
        code: "INVALID_WEBHOOK_SIGNATURE",
        message: "Missing or invalid X-Hub-Signature-256 signature",
        requestId: request.id,
      },
    });
  }

  const res = await ingestSignedWebhookEvent({
    provider: "whatsapp_cloud",
    rawBody,
  });

  return reply.status(200).send({
    ok: true,
    mode: whatsappAdapter.mode(),
    received: true,
    status: res.status,
    eventId: res.eventId || undefined,
  });
}

export async function handleMetaLeadsWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const env = getEnv();
  const rawBody = extractRawBuffer(request.body);
  const sigHeader = request.headers["x-hub-signature-256"];
  const sig = typeof sigHeader === "string" ? sigHeader : undefined;

  if (!verifyMetaHubSignature256(rawBody, sig, env.META_APP_SECRET)) {
    return reply.status(401).send({
      error: {
        code: "INVALID_WEBHOOK_SIGNATURE",
        message: "Missing or invalid X-Hub-Signature-256 signature",
        requestId: request.id,
      },
    });
  }

  const res = await ingestSignedWebhookEvent({
    provider: "meta_leads",
    rawBody,
  });

  // Always return 200 after valid signature even if downstream processing failed (prevents infinite retries)
  return reply.status(200).send({
    ok: true,
    mode: metaLeadsAdapter.mode(),
    received: true,
    status: res.status,
    eventId: res.eventId || undefined,
  });
}

export async function handleLinkedinLeadsWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const env = getEnv();
  const rawBody = extractRawBuffer(request.body);
  const sigHeader = request.headers[LINKEDIN_SIMULATED_SIGNATURE_HEADER];
  const sig = typeof sigHeader === "string" ? sigHeader : undefined;

  if (
    !verifyLinkedinSimulatedSignature(
      rawBody,
      sig,
      env.LINKEDIN_SIMULATED_SECRET,
    )
  ) {
    return reply.status(401).send({
      error: {
        code: "INVALID_WEBHOOK_SIGNATURE",
        message: `Missing or invalid ${LINKEDIN_SIMULATED_SIGNATURE_HEADER} signature`,
        requestId: request.id,
      },
    });
  }

  const res = await ingestSignedWebhookEvent({
    provider: "linkedin_leads",
    rawBody,
  });

  return reply.status(200).send({
    ok: true,
    mode: linkedinLeadsAdapter.mode(),
    received: true,
    status: res.status,
    eventId: res.eventId || undefined,
  });
}
