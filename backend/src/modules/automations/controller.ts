import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  createAutomationRuleBodySchema,
  dryRunRuleBodySchema,
  listAutomationRunsQuerySchema,
  ruleIdParamsSchema,
  runTickRequestBodySchema,
  slaSettingsSchema,
  updateAutomationRuleBodySchema,
} from "./schemas.js";
import {
  createAutomationRuleService,
  deleteAutomationRuleService,
  dryRunRuleService,
  getSlaSettingsService,
  listAutomationRulesService,
  listAutomationRunsService,
  listScheduledJobsService,
  runManualOrDemoTickService,
  updateAutomationRuleService,
  updateSlaSettingsService,
} from "./service.js";

export async function handleListAutomationRules(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listAutomationRulesService(session.user));
}

export async function handleCreateAutomationRule(
  request: FastifyRequest<{ Body: z.infer<typeof createAutomationRuleBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await createAutomationRuleService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleUpdateAutomationRule(
  request: FastifyRequest<{
    Params: z.infer<typeof ruleIdParamsSchema>;
    Body: z.infer<typeof updateAutomationRuleBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateAutomationRuleService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleDeleteAutomationRule(
  request: FastifyRequest<{ Params: z.infer<typeof ruleIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await deleteAutomationRuleService(
        session.user,
        request.params.id,
        getClientIp(request),
      ),
    );
}

export async function handleDryRunRule(
  request: FastifyRequest<{
    Params: z.infer<typeof ruleIdParamsSchema>;
    Body: z.infer<typeof dryRunRuleBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await dryRunRuleService(session.user, request.params.id, request.body));
}

export async function handleListAutomationRuns(
  request: FastifyRequest<{
    Querystring: z.infer<typeof listAutomationRunsQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await listAutomationRunsService(session.user, request.query));
}

export async function handleListScheduledJobs(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listScheduledJobsService(session.user));
}

export async function handleGetSlaSettings(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await getSlaSettingsService(session.user));
}

export async function handleUpdateSlaSettings(
  request: FastifyRequest<{ Body: z.infer<typeof slaSettingsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateSlaSettingsService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleRunAutomationTick(
  request: FastifyRequest<{ Body: z.infer<typeof runTickRequestBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await runManualOrDemoTickService(
        session.user,
        request.body.mode,
        getClientIp(request),
      ),
    );
}
