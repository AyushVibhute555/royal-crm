import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireRoles } from "../../middleware/session.js";
import {
  anonymiseLead,
  approveDataRequest,
  createDataRequest,
  executeDataRequest,
  exportDataRequest,
  getLeadAccessLog,
  getSecurityOverview,
  listConsentLedger,
  listDataRequests,
  listSecurityAlerts,
  listSessions,
  offboardAgent,
  patchSecurityPolicy,
  revokeAllSessions,
  revokeConsent,
  revokeSession,
} from "./service.js";
import {
  anonymiseLeadBodySchema,
  anonymiseLeadParamsSchema,
  consentLedgerQuerySchema,
  offboardAgentBodySchema,
  revokeConsentBodySchema,
  revokeConsentParamsSchema,
  revokeSessionParamsSchema,
  revokeUserParamsSchema,
  securityPolicyPatchSchema,
} from "./schemas.js";

export async function registerSecurityRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get("/api/security/overview", async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await getSecurityOverview(session.user));
  });

  typed.get("/api/security/sessions", async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    return reply.send({ items: await listSessions(session.user) });
  });

  typed.post("/api/security/sessions/:sessionId/revoke", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: { params: revokeSessionParamsSchema, body: z.object({ reason: z.string().trim().min(3).max(240) }) },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    const result = await revokeSession(session.user, (request.params as { sessionId: string }).sessionId, request.body.reason);
    return reply.send(result);
  });

  typed.post("/api/security/users/:userId/revoke-all", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: { params: revokeUserParamsSchema, body: z.object({ reason: z.string().trim().min(3).max(240) }) },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    const result = await revokeAllSessions(session.user, (request.params as { userId: string }).userId, request.body.reason);
    return reply.send(result);
  });

  typed.post("/api/security/offboard-agent", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    schema: { body: offboardAgentBodySchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    return reply.send(await offboardAgent(session.user, request.body));
  });

  typed.get("/api/security/consent-ledger", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: { querystring: consentLedgerQuerySchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await listConsentLedger(session.user, request.query));
  });

  typed.patch("/api/security/consent-ledger/:id", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    schema: { params: revokeConsentParamsSchema, body: revokeConsentBodySchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await revokeConsent(session.user, (request.params as { id: string }).id, request.body.reason));
  });

  typed.post("/api/security/leads/:leadId/anonymise", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    schema: { params: anonymiseLeadParamsSchema, body: anonymiseLeadBodySchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    return reply.send(await anonymiseLead(session.user, (request.params as { leadId: string }).leadId, request.body));
  });

  typed.get("/api/leads/:leadId/access-log", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await getLeadAccessLog(session.user, (request.params as { leadId: string }).leadId));
  });

  typed.get("/api/security/policy", async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    const overview = await getSecurityOverview(session.user);
    return reply.send({ policy: overview.policy });
  });

  typed.patch("/api/security/policy", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: { body: securityPolicyPatchSchema },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    return reply.send(await patchSecurityPolicy(session.user, request.body));
  });

  typed.get("/api/security/alerts", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await listSecurityAlerts(session.user));
  });

  typed.post("/api/security/alerts/:id/acknowledge", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    await requireRoles(request, ["owner_admin"]);
    return reply.send({ acknowledged: true, id: (request.params as { id: string }).id });
  });

  typed.post("/api/security/data-requests", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: { body: z.object({
      requestType: z.enum(["deletion", "access"]),
      leadId: z.string().uuid().optional(),
      contactId: z.string().uuid().optional(),
      subjectName: z.string().trim().min(1).max(120),
      subjectReference: z.string().trim().min(1).max(120),
      reason: z.string().trim().min(3).max(240),
      dueAt: z.string().datetime(),
    }) },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await createDataRequest(session.user, request.body));
  });

  typed.get("/api/security/data-requests", async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    return reply.send(await listDataRequests(session.user));
  });

  typed.post("/api/security/data-requests/:id/approve", {
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    schema: { body: z.object({ reason: z.string().trim().min(3).max(240) }) },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    const body = request.body as { reason: string };
    return reply.send(await approveDataRequest(session.user, (request.params as { id: string }).id, body.reason));
  });

  typed.post("/api/security/data-requests/:id/execute", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    schema: { body: z.object({ reason: z.string().trim().min(3).max(240) }) },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin"]);
    const body = request.body as { reason: string };
    return reply.send(await executeDataRequest(session.user, (request.params as { id: string }).id, body.reason));
  });

  typed.get("/api/security/data-requests/:id/export", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const session = await requireRoles(request, ["owner_admin", "manager"]);
    const payload = await exportDataRequest(session.user, (request.params as { id: string }).id);
    return reply.header("Content-Type", "application/json").send(payload);
  });
}
