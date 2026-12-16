import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleGetCapiOverview,
  handleGetIntegrationsStatus,
  handleListIntegrationEvents,
  handleReplayIntegrationEvent,
  handleRevealMetaVerifyToken,
  handleRevealWhatsappVerifyToken,
  handleSimulateBatch,
  handleSimulateLinkedinLead,
  handleSimulateMetaLead,
  handleSimulateWhatsappWebhook,
  handleTestConnection,
  handleUpdateCapiMapping,
  handleUpdateRetention,
} from "./controller.js";
import {
  capiOverviewResponseSchema,
  eventIdParamsSchema,
  integrationsStatusResponseSchema,
  listIntegrationEventsQuerySchema,
  listIntegrationEventsResponseSchema,
  replayEventResponseSchema,
  revealVerifyTokenResponseSchema,
  simulateBatchBodySchema,
  simulateLinkedinLeadBodySchema,
  simulateMetaLeadBodySchema,
  simulateWhatsappWebhookBodySchema,
  simulationActionResponseSchema,
  testConnectionBodySchema,
  updateCapiMappingBodySchema,
  updateRetentionBodySchema,
} from "./schemas.js";

export async function registerIntegrationsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/integrations/status",
    {
      schema: {
        tags: ["Integrations"],
        summary: "Integration hub status cards from adapter mode() + 7-day counts",
        response: { 200: integrationsStatusResponseSchema },
      },
    },
    handleGetIntegrationsStatus,
  );

  typed.post(
    "/api/integrations/meta-verify-token/reveal",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["Integrations"],
        summary: "Reveal META_LEADS_VERIFY_TOKEN (Owner only, audited)",
        response: { 200: revealVerifyTokenResponseSchema },
      },
    },
    handleRevealMetaVerifyToken,
  );

  typed.post(
    "/api/integrations/whatsapp-verify-token/reveal",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["Integrations"],
        summary: "Reveal WHATSAPP_VERIFY_TOKEN (Owner only, audited)",
        response: { 200: revealVerifyTokenResponseSchema },
      },
    },
    handleRevealWhatsappVerifyToken,
  );

  typed.get(
    "/api/integrations/events",
    {
      schema: {
        tags: ["Integrations"],
        summary:
          "List webhook integration events with masked phone/email (Marketing gets counts only)",
        querystring: listIntegrationEventsQuerySchema,
        response: { 200: listIntegrationEventsResponseSchema },
      },
    },
    handleListIntegrationEvents,
  );

  typed.post(
    "/api/integrations/events/:id/replay",
    {
      schema: {
        tags: ["Integrations"],
        summary: "Replay a webhook event idempotently (Owner/Manager, audited)",
        params: eventIdParamsSchema,
        response: { 200: replayEventResponseSchema },
      },
    },
    handleReplayIntegrationEvent,
  );

  typed.get(
    "/api/integrations/capi",
    {
      schema: {
        tags: ["Integrations"],
        summary: "Get simulated CAPI stage mapping and hashed event log",
        response: { 200: capiOverviewResponseSchema },
      },
    },
    handleGetCapiOverview,
  );

  typed.put(
    "/api/integrations/capi/mapping",
    {
      schema: {
        tags: ["Integrations"],
        summary: "Update CAPI stage-to-event mapping (Owner/Manager, audited)",
        body: updateCapiMappingBodySchema,
        response: { 200: capiOverviewResponseSchema },
      },
    },
    handleUpdateCapiMapping,
  );

  typed.put(
    "/api/integrations/retention",
    {
      schema: {
        tags: ["Integrations"],
        summary: "Update webhook payload retention days (Owner only, audited)",
        body: updateRetentionBodySchema,
        response: { 200: z.object({ retentionDays: z.number().int() }) },
      },
    },
    handleUpdateRetention,
  );

  typed.post(
    "/api/integrations/simulate/meta-lead",
    {
      schema: {
        tags: ["Integrations"],
        summary:
          "DEMO_MODE + Owner: simulate a signed Meta Lead Ads webhook over HTTP",
        body: simulateMetaLeadBodySchema,
        response: { 200: simulationActionResponseSchema },
      },
    },
    handleSimulateMetaLead,
  );

  typed.post(
    "/api/integrations/simulate/linkedin-lead",
    {
      schema: {
        tags: ["Integrations"],
        summary:
          "DEMO_MODE + Owner: simulate a signed LinkedIn Lead Gen webhook over HTTP",
        body: simulateLinkedinLeadBodySchema,
        response: { 200: simulationActionResponseSchema },
      },
    },
    handleSimulateLinkedinLead,
  );

  typed.post(
    "/api/integrations/simulate/batch",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Integrations"],
        summary:
          "DEMO_MODE + Owner: simulate a batch of up to 25 signed webhook leads",
        body: simulateBatchBodySchema,
        response: { 200: simulationActionResponseSchema },
      },
    },
    handleSimulateBatch,
  );

  typed.post(
    "/api/integrations/test-connection",
    {
      schema: {
        tags: ["Integrations"],
        summary: "DEMO_MODE + Owner: send a signed test connection webhook event",
        body: testConnectionBodySchema,
        response: { 200: simulationActionResponseSchema },
      },
    },
    handleTestConnection,
  );

  typed.post(
    "/api/integrations/simulate/whatsapp-webhook",
    {
      schema: {
        tags: ["Integrations"],
        summary:
          "DEMO_MODE + Owner: simulate a signed WhatsApp Cloud webhook (inbound phone, phoneless BSUID, or read status)",
        body: simulateWhatsappWebhookBodySchema,
        response: { 200: simulationActionResponseSchema },
      },
    },
    handleSimulateWhatsappWebhook,
  );
}
