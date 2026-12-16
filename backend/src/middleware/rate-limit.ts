import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";

export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: true,
    max: 1200,
    timeWindow: "1 minute",
    allowList: (request) => {
      const path = request.url.split("?")[0] ?? request.url;
      // Better Auth applies its own DB-backed rate limiting on /api/auth/*;
      // sensitive endpoints (reveal, CSV import/export, PDFs, public capture) enforce strict per-route limits.
      return (
        path === "/api/health" ||
        path === "/api/ready" ||
        path === "/api/session" ||
        path === "/api/config" ||
        path.startsWith("/api/auth/")
      );
    },
    errorResponseBuilder: (request, context) => ({
      statusCode: 429,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: `Rate limit exceeded. Retry in ${Math.ceil(context.ttl / 1000)} seconds.`,
        requestId: request.id,
      },
    }),
  });
}
