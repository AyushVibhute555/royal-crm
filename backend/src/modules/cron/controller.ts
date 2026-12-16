import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getEnv } from "../../config/env.js";
import { runSchedulerTick } from "../../jobs/index.js";

function verifyCronSecret(
  provided: string | undefined,
  expected: string | undefined,
): boolean {
  if (!expected || !provided) return false;
  const cleanProvided = provided.trim();
  const cleanExpected = expected.trim();
  const a = Buffer.from(cleanProvided, "utf8");
  const b = Buffer.from(cleanExpected, "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function handleCronTick(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const env = getEnv();
  if (!env.CRON_SECRET) {
    return reply.status(503).send({
      error: {
        code: "CRON_NOT_CONFIGURED",
        message: "CRON_SECRET is not configured on this server.",
        requestId: request.id,
      },
    });
  }

  const authHeader = request.headers.authorization;
  const bearerToken =
    typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : undefined;
  const headerToken =
    typeof request.headers["x-cron-secret"] === "string"
      ? request.headers["x-cron-secret"]
      : undefined;

  if (!verifyCronSecret(bearerToken ?? headerToken, env.CRON_SECRET)) {
    return reply.status(401).send({
      error: {
        code: "INVALID_CRON_SECRET",
        message: "Missing or invalid CRON_SECRET credentials.",
        requestId: request.id,
      },
    });
  }

  const summary = await runSchedulerTick({ source: "cron" });
  return reply.status(200).send({
    ok: true,
    ...summary,
  });
}
