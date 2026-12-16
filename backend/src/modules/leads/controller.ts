import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  bulkLeadsBodySchema,
  createLeadBodySchema,
  createNoteBodySchema,
  createSavedViewBodySchema,
  createTaskBodySchema,
  leadIdParamsSchema,
  leadsSinceQuerySchema,
  listLeadsQuerySchema,
  mergeLeadBodySchema,
  revealContactBodySchema,
  taskIdParamsSchema,
  updateLeadBodySchema,
  updateTaskBodySchema,
  viewIdParamsSchema,
} from "./schemas.js";
import {
  addLeadNoteService,
  bulkLeadsService,
  createLeadService,
  createLeadTaskService,
  createSavedViewService,
  deleteLeadTaskService,
  deleteSavedViewService,
  getLeadDetailService,
  getLeadDuplicatesService,
  getLeadOptionsService,
  getLeadsSinceService,
  listLeadsService,
  listLeadTasksService,
  listSavedViewsService,
  mergeLeadService,
  revealLeadContactService,
  updateLeadService,
  updateLeadTaskService,
} from "./service.js";

export async function handleListLeads(
  request: FastifyRequest<{ Querystring: z.infer<typeof listLeadsQuerySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await listLeadsService(session.user, request.query);
  return reply.status(200).send(result);
}

export async function handleGetLeadsSince(
  request: FastifyRequest<{ Querystring: z.infer<typeof leadsSinceQuerySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getLeadsSinceService(session.user, request.query);
  return reply.status(200).send(result);
}

export async function handleGetLeadOptions(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getLeadOptionsService(session.user);
  return reply.status(200).send(result);
}

export async function handleCreateLead(
  request: FastifyRequest<{ Body: z.infer<typeof createLeadBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await createLeadService(session.user, request.body);
  return reply.status(result.deduplicated ? 200 : 201).send(result);
}

export async function handleGetLeadDetail(
  request: FastifyRequest<{ Params: z.infer<typeof leadIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getLeadDetailService(
    session.user,
    request.params.id,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleUpdateLead(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Body: z.infer<typeof updateLeadBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await updateLeadService(
    session.user,
    request.params.id,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleBulkLeads(
  request: FastifyRequest<{ Body: z.infer<typeof bulkLeadsBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await bulkLeadsService(
    session.user,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleRevealLeadContact(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Body: z.infer<typeof revealContactBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await revealLeadContactService(
    session.user,
    request.params.id,
    request.body?.reason,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleAddLeadNote(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Body: z.infer<typeof createNoteBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await addLeadNoteService(
    session.user,
    request.params.id,
    request.body.body,
  );
  return reply.status(201).send(result);
}

export async function handleListLeadTasks(
  request: FastifyRequest<{ Params: z.infer<typeof leadIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const items = await listLeadTasksService(session.user, request.params.id);
  return reply.status(200).send({ items });
}

export async function handleCreateLeadTask(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Body: z.infer<typeof createTaskBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const task = await createLeadTaskService(
    session.user,
    request.params.id,
    request.body,
  );
  return reply.status(201).send(task);
}

export async function handleUpdateLeadTask(
  request: FastifyRequest<{
    Params: z.infer<typeof taskIdParamsSchema>;
    Body: z.infer<typeof updateTaskBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const task = await updateLeadTaskService(
    session.user,
    request.params.id,
    request.params.taskId,
    request.body,
  );
  return reply.status(200).send(task);
}

export async function handleDeleteLeadTask(
  request: FastifyRequest<{ Params: z.infer<typeof taskIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await deleteLeadTaskService(
    session.user,
    request.params.id,
    request.params.taskId,
  );
  return reply.status(200).send(result);
}

export async function handleGetLeadDuplicates(
  request: FastifyRequest<{ Params: z.infer<typeof leadIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await getLeadDuplicatesService(
    session.user,
    request.params.id,
  );
  return reply.status(200).send(result);
}

export async function handleMergeLead(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Body: z.infer<typeof mergeLeadBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await mergeLeadService(
    session.user,
    request.params.id,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(result);
}

export async function handleListSavedViews(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await listSavedViewsService(session.user);
  return reply.status(200).send(result);
}

export async function handleCreateSavedView(
  request: FastifyRequest<{ Body: z.infer<typeof createSavedViewBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const view = await createSavedViewService(session.user, request.body);
  return reply.status(201).send(view);
}

export async function handleDeleteSavedView(
  request: FastifyRequest<{ Params: z.infer<typeof viewIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await deleteSavedViewService(
    session.user,
    request.params.viewId,
  );
  return reply.status(200).send(result);
}
