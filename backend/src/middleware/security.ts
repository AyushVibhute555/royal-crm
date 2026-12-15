import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import type { FastifyInstance } from "fastify";
import { getAllowedOrigins, getEnv } from "../config/env.js";

const ORIGIN_EXEMPT_PREFIXES = ["/api/health", "/api/ready", "/api/webhooks/"];

export async function registerSecurityMiddleware(
  app: FastifyInstance,
): Promise<void> {
  const env = getEnv();
  const allowedOrigins = getAllowedOrigins(env);

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });

  await app.register(cors, {
    origin(origin, cb) {
      if (!origin) {
        cb(null, true);
        return;
      }
      if (allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
  });

  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (!origin) {
      return;
    }
    const urlPath = request.url.split("?")[0] ?? request.url;
    if (ORIGIN_EXEMPT_PREFIXES.some((prefix) => urlPath.startsWith(prefix))) {
      return;
    }
    if (!allowedOrigins.includes(origin)) {
      return reply.status(403).send({
        error: {
          code: "FORBIDDEN_ORIGIN",
          message: "Origin not allowed",
          requestId: request.id,
        },
      });
    }
  });
}
