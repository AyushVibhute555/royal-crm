import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleLinkedinLeadsWebhook,
  handleMetaLeadsWebhook,
  handleWhatsappVerify,
  handleWhatsappWebhook,
} from "./controller.js";
import { webhookAckSchema, whatsappVerifyQuerySchema } from "./schemas.js";

export async function registerWebhookRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/webhooks/whatsapp",
    {
      schema: {
        tags: ["Webhooks"],
        summary: "WhatsApp Cloud API webhook verification",
        querystring: whatsappVerifyQuerySchema,
      },
    },
    handleWhatsappVerify,
  );

  typed.post(
    "/api/webhooks/whatsapp",
    {
      schema: {
        tags: ["Webhooks"],
        summary: "WhatsApp Cloud API inbound event receiver",
        response: { 200: webhookAckSchema },
      },
    },
    handleWhatsappWebhook,
  );

  typed.post(
    "/api/webhooks/meta-leads",
    {
      schema: {
        tags: ["Webhooks"],
        summary: "Meta Lead Ads webhook receiver",
        response: { 200: webhookAckSchema },
      },
    },
    handleMetaLeadsWebhook,
  );

  typed.post(
    "/api/webhooks/linkedin-leads",
    {
      schema: {
        tags: ["Webhooks"],
        summary: "LinkedIn Lead Gen Forms webhook receiver",
        response: { 200: webhookAckSchema },
      },
    },
    handleLinkedinLeadsWebhook,
  );
}
