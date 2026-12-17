import { randomUUID } from "node:crypto";
import multipart from "@fastify/multipart";
import swagger from "@fastify/swagger";
import Fastify, { type FastifyInstance } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { getEnv } from "./config/env.js";
import { registerErrorHandler } from "./middleware/error-handler.js";
import { registerRateLimit } from "./middleware/rate-limit.js";
import { registerRequestId } from "./middleware/request-id.js";
import { registerSecurityMiddleware } from "./middleware/security.js";
import { registerAuditRoutes } from "./modules/audit/index.js";
import { registerAuthRoutes } from "./modules/auth/index.js";
import { registerAutomationsRoutes } from "./modules/automations/index.js";
import { registerBookingsRoutes } from "./modules/bookings/index.js";
import { registerCampaignsRoutes } from "./modules/campaigns/index.js";
import { registerCronRoutes } from "./modules/cron/index.js";
import { registerDashboardRoutes } from "./modules/dashboard/index.js";
import { registerDocumentsRoutes } from "./modules/documents/index.js";
import { registerEventsRoutes } from "./modules/events/index.js";
import { registerHealthRoutes } from "./modules/health/index.js";
import { registerInboxRoutes } from "./modules/inbox/index.js";
import { registerIntegrationsRoutes } from "./modules/integrations/index.js";
import { registerInventoryRoutes } from "./modules/inventory/index.js";
import { registerLandingPagesRoutes } from "./modules/landing-pages/index.js";
import { registerLeadsRoutes } from "./modules/leads/index.js";
import { registerNotificationsRoutes } from "./modules/notifications/index.js";
import { registerPipelineRoutes } from "./modules/pipeline/index.js";
import { registerPublicCaptureRoutes } from "./modules/public-capture/index.js";
import { registerSecurityRoutes } from "./modules/security/index.js";
import { registerSettingsRoutes } from "./modules/settings/index.js";
import { registerReportsRoutes } from "./modules/reports/index.js";
import { registerVisitsRoutes } from "./modules/visits/index.js";
import { registerWebhookRoutes } from "./modules/webhooks/index.js";

export async function buildApp(): Promise<FastifyInstance> {
  const env = getEnv();

  const app = Fastify({
    trustProxy:
      env.TRUSTED_PROXY_HOPS > 0
        ? (_address: string, hop: number) => hop < env.TRUSTED_PROXY_HOPS
        : false,
    bodyLimit: 2 * 1024 * 1024,
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      return typeof incoming === "string" && incoming.trim().length > 0
        ? incoming.trim()
        : randomUUID();
    },
    logger:
      env.NODE_ENV === "test"
        ? false
        : {
            level: env.NODE_ENV === "production" ? "info" : "debug",
            redact: ["req.headers.authorization", "req.headers.cookie"],
          },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: {
        title: "Royal Infra Realty CRM API",
        version: "0.1.5",
        description:
          "Fastify REST API for Royal Infra Realty private lead CRM.",
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 2 * 1024 * 1024, // 2 MB strict CSV cap
      files: 1,
    },
  });

  await registerRequestId(app);
  await registerSecurityMiddleware(app);
  await registerRateLimit(app);
  registerErrorHandler(app);

  app.get("/api/openapi.json", async () => app.swagger());

  await registerHealthRoutes(app);
  await registerAuthRoutes(app);
  await registerDashboardRoutes(app);
  await registerSecurityRoutes(app);
  await registerSettingsRoutes(app);
  await registerReportsRoutes(app);
  await registerLeadsRoutes(app);
  await registerInventoryRoutes(app);
  await registerBookingsRoutes(app);
  await registerDocumentsRoutes(app);
  await registerPipelineRoutes(app);
  await registerCampaignsRoutes(app);
  await registerLandingPagesRoutes(app);
  await registerPublicCaptureRoutes(app);
  await registerAuditRoutes(app);
  await registerInboxRoutes(app);
  await registerIntegrationsRoutes(app);
  await registerWebhookRoutes(app);
  await registerAutomationsRoutes(app);
  await registerNotificationsRoutes(app);
  await registerVisitsRoutes(app);
  await registerEventsRoutes(app);
  await registerCronRoutes(app);

  return app;
}
