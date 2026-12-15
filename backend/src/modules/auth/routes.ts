import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleBetterAuth,
  handleDemoRoleSwitch,
  handleGetSession,
} from "./controller.js";
import {
  roleSwitchBodySchema,
  roleSwitchResponseSchema,
  sessionResponseSchema,
} from "./schemas.js";

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.route({
    method: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    url: "/api/auth/*",
    schema: {
      hide: true,
    },
    handler: handleBetterAuth,
  });

  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/session",
    {
      schema: {
        tags: ["Auth"],
        summary: "Current authenticated CRM user and session",
        response: {
          200: sessionResponseSchema,
        },
      },
    },
    handleGetSession,
  );

  typed.post(
    "/api/demo/role-switch",
    {
      schema: {
        tags: ["Auth"],
        summary: "Demo-only one-click role sign-in (DEMO_MODE=true)",
        body: roleSwitchBodySchema,
        response: {
          200: roleSwitchResponseSchema,
        },
      },
    },
    handleDemoRoleSwitch,
  );
}
