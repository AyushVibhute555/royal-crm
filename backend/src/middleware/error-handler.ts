import type { FastifyError, FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { AuthorizationError } from "./authz.js";

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    if (error instanceof AuthorizationError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.statusCode === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
          message: error.message,
          requestId: request.id,
        },
      });
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          requestId: request.id,
          details: error.validation,
        },
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      error.statusCode === 429 &&
      "error" in error
    ) {
      return reply.status(429).send({ error: (error as { error: unknown }).error });
    }

    const statusCode =
      "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : 500;

    if (statusCode >= 500) {
      request.log.error({ err: error }, "Unhandled server error");
    }

    return reply.status(statusCode).send({
      error: {
        code:
          statusCode >= 500
            ? "INTERNAL_ERROR"
            : "code" in error && typeof error.code === "string"
              ? error.code
              : "REQUEST_ERROR",
        message:
          statusCode >= 500
            ? "Internal server error"
            : error.message || "Bad request",
        requestId: request.id,
      },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send({
      error: {
        code: "NOT_FOUND",
        message: `Route ${request.method} ${request.url} not found`,
        requestId: request.id,
      },
    });
  });
}
