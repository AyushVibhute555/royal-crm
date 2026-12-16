import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  healthResponseSchema,
  publicConfigResponseSchema,
  readyResponseSchema,
} from "./schemas.js";

export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/health",
    {
      schema: {
        tags: ["System"],
        summary: "Liveness probe",
        response: {
          200: healthResponseSchema,
        },
      },
    },
    async () => ({
      status: "ok" as const,
      service: "royal-infra-crm-backend",
    }),
  );

  typed.get(
    "/api/ready",
    {
      schema: {
        tags: ["System"],
        summary: "Database readiness probe",
        response: {
          200: readyResponseSchema,
          503: readyResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      try {
        await getDb().execute(sql`SELECT 1`);
        return {
          status: "ok" as const,
          database: "connected" as const,
        };
      } catch {
        return reply.status(503).send({
          status: "error" as const,
          database: "unreachable" as const,
        });
      }
    },
  );

  typed.get(
    "/api/config",
    {
      schema: {
        tags: ["System"],
        summary: "Public runtime configuration flags (no secrets)",
        response: {
          200: publicConfigResponseSchema,
        },
      },
    },
    async () => {
      const env = getEnv();
      return {
        demoMode: env.DEMO_MODE,
        demoTimeScale: env.DEMO_TIME_SCALE,
        whatsappMode: env.WHATSAPP_MODE,
        metaCapiMode: env.META_CAPI_MODE,
        metaGraphVersion: env.META_GRAPH_VERSION,
      };
    },
  );
}
