import type { FastifyReply, FastifyRequest } from "fastify";
import { getEnv } from "../../config/env.js";
import { whatsappAdapter } from "../../integrations/whatsapp/index.js";
import { metaLeadsAdapter } from "../../integrations/meta-leads/index.js";
import { linkedinLeadsAdapter } from "../../integrations/linkedin/index.js";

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

export async function handleWhatsappWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  whatsappAdapter.parseInbound(request.body);
  return reply.status(200).send({
    ok: true,
    mode: whatsappAdapter.mode(),
    received: true,
  });
}

export async function handleMetaLeadsWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  metaLeadsAdapter.parseInbound(request.body);
  return reply.status(200).send({
    ok: true,
    mode: metaLeadsAdapter.mode(),
    received: true,
  });
}

export async function handleLinkedinLeadsWebhook(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  linkedinLeadsAdapter.parseInbound(request.body);
  return reply.status(200).send({
    ok: true,
    mode: linkedinLeadsAdapter.mode(),
    received: true,
  });
}
