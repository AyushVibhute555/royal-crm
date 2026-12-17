import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireRoles } from "../../middleware/session.js";
import {
  assignmentPreviewSchema,
  assignmentSlaPatchSchema,
  publicBrandingPatchSchema,
  teamRolePatchSchema,
  templateCreateSettingsSchema,
  templatePatchSettingsSchema,
} from "./schemas.js";
import {
  createTemplateSetting,
  getSettingsOverview,
  patchAssignmentSla,
  patchPublicBranding,
  patchTeamRole,
  patchTemplateSetting,
  previewAssignment,
} from "./service.js";

export async function registerSettingsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get("/api/settings", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await getSettingsOverview(session.user));
  });

  typed.patch("/api/settings/team-roles/:userId", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: {
      params: z.object({ userId: z.string().min(1) }),
      body: teamRolePatchSchema,
    },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    return reply.send(await patchTeamRole(session.user, (request.params as { userId: string }).userId, request.body));
  });

  typed.patch("/api/settings/assignment-sla", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: { body: assignmentSlaPatchSchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await patchAssignmentSla(session.user, request.body));
  });

  typed.post("/api/settings/assignment-sla/preview", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: { body: assignmentPreviewSchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await previewAssignment(session.user, request.body));
  });

  typed.patch("/api/settings/public-branding", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: { body: publicBrandingPatchSchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await patchPublicBranding(session.user, request.body));
  });

  typed.post("/api/settings/templates", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: { body: templateCreateSettingsSchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.status(201).send(await createTemplateSetting(session.user, request.body));
  });

  typed.patch("/api/settings/templates/:templateId", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: {
      params: z.object({ templateId: z.string().uuid() }),
      body: templatePatchSettingsSchema,
    },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await patchTemplateSetting(session.user, (request.params as { templateId: string }).templateId, request.body));
  });

  typed.get("/api/settings/pipeline", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    const overview = await getSettingsOverview(session.user);
    return reply.send({ pipeline: overview.pipeline, sectionVersion: overview.sectionVersion });
  });

  typed.get("/api/settings/inventory-booking", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    const overview = await getSettingsOverview(session.user);
    return reply.send({ inventoryBooking: overview.inventoryBooking, sectionVersion: overview.sectionVersion });
  });
}
