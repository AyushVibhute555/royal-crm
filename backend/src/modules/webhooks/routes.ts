import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleLinkedinLeadsWebhook,
  handleMetaLeadsVerify,
  handleMetaLeadsWebhook,
  handleWhatsappVerify,
  handleWhatsappWebhook,
} from "./controller.js";
import {
  metaLeadsVerifyQuerySchema,
  webhookAckSchema,
  whatsappVerifyQuerySchema,
} from "./schemas.js";

const WEBHOOK_BODY_LIMIT = 256 * 1024; // 256 KB

export async function registerWebhookRoutes(
  app: FastifyInstance,
): Promise<void> {
  await app.register(async (webhookApp) => {
    // Capture exact unmodified raw bytes for signature verification (scoped strictly to /api/webhooks/*)
    webhookApp.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      (_req, body, done) => {
        done(null, body);
      },
    );

    // Webhooks must never set cookies or emit browser CORS headers
    webhookApp.addHook("onSend", async (_request, reply, payload) => {
      reply.removeHeader("set-cookie");
      reply.removeHeader("access-control-allow-origin");
      reply.removeHeader("access-control-allow-credentials");
      reply.header("Cache-Control", "no-store");
      return payload;
    });

    const typed = webhookApp.withTypeProvider<ZodTypeProvider>();

    typed.get(
      "/api/webhooks/whatsapp",
      {
        schema: {
          tags: ["Webhooks"],
          summary: "WhatsApp Cloud API webhook verification handshake",
          querystring: whatsappVerifyQuerySchema,
        },
      },
      handleWhatsappVerify,
    );

    typed.post(
      "/api/webhooks/whatsapp",
      {
        bodyLimit: WEBHOOK_BODY_LIMIT,
        schema: {
          tags: ["Webhooks"],
          summary: "WhatsApp Cloud API inbound event receiver (raw-body HMAC)",
          response: { 200: webhookAckSchema },
        },
      },
      handleWhatsappWebhook,
    );

    typed.get(
      "/api/webhooks/meta-leads",
      {
        schema: {
          tags: ["Webhooks"],
          summary: "Meta Lead Ads webhook verification handshake",
          querystring: metaLeadsVerifyQuerySchema,
        },
      },
      handleMetaLeadsVerify,
    );

    typed.post(
      "/api/webhooks/meta-leads",
      {
        bodyLimit: WEBHOOK_BODY_LIMIT,
        schema: {
          tags: ["Webhooks"],
          summary: "Meta Lead Ads webhook receiver (raw-body X-Hub-Signature-256)",
          response: { 200: webhookAckSchema },
        },
      },
      handleMetaLeadsWebhook,
    );

    typed.post(
      "/api/webhooks/linkedin-leads",
      {
        bodyLimit: WEBHOOK_BODY_LIMIT,
        schema: {
          tags: ["Webhooks"],
          summary:
            "LinkedIn Lead Gen Forms simulated webhook receiver (raw-body X-Royal-Simulated-Signature)",
          response: { 200: webhookAckSchema },
        },
      },
      handleLinkedinLeadsWebhook,
    );
  });
}
