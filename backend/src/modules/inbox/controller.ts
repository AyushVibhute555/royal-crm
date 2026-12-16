import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  addInternalNoteBodySchema,
  assignConversationBodySchema,
  conversationIdParamsSchema,
  createSavedReplyBodySchema,
  createTemplateBodySchema,
  leadIdParamsSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  quickStageBodySchema,
  quickTaskBodySchema,
  savedReplyIdParamsSchema,
  sendTemplateMessageBodySchema,
  sendTextMessageBodySchema,
  shareBrochureBodySchema,
  simulateCustomerReplyBodySchema,
  templateIdParamsSchema,
  updateConversationStatusBodySchema,
  updateSavedReplyBodySchema,
  updateTemplateBodySchema,
} from "./schemas.js";
import { shareBrochureOnWhatsappService } from "./brochure.service.js";
import {
  addInternalNoteService,
  assignConversationService,
  sendTemplateMessageService,
  sendTextMessageService,
  simulateCustomerReplyService,
  updateConversationStatusService,
} from "./send.service.js";
import {
  createSavedReplyService,
  createTemplateService,
  deleteSavedReplyService,
  deleteTemplateService,
  getConversationDetailService,
  getOrCreateLeadConversationService,
  getUnreadCountService,
  listConversationsService,
  listSavedRepliesService,
  listTemplatesService,
  markConversationReadService,
  quickStageFromConversationService,
  quickTaskFromConversationService,
  updateSavedReplyService,
  updateTemplateService,
} from "./service.js";

export async function handleGetUnreadCount(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await getUnreadCountService(session.user));
}

export async function handleListConversations(
  request: FastifyRequest<{
    Querystring: z.infer<typeof listConversationsQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await listConversationsService(session.user, request.query));
}

export async function handleGetConversationDetail(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Querystring: z.infer<typeof listMessagesQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await getConversationDetailService(
        session.user,
        request.params.id,
        request.query,
      ),
    );
}

export async function handleGetLeadConversation(
  request: FastifyRequest<{
    Params: z.infer<typeof leadIdParamsSchema>;
    Querystring: z.infer<typeof listMessagesQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await getOrCreateLeadConversationService(
        session.user,
        request.params.leadId,
        request.query,
      ),
    );
}

export async function handleSendTextMessage(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof sendTextMessageBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await sendTextMessageService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleSendTemplateMessage(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof sendTemplateMessageBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await sendTemplateMessageService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleAddInternalNote(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof addInternalNoteBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await addInternalNoteService(
        session.user,
        request.params.id,
        request.body,
      ),
    );
}

export async function handleAssignConversation(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof assignConversationBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await assignConversationService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleUpdateConversationStatus(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof updateConversationStatusBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateConversationStatusService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleMarkConversationRead(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await markConversationReadService(session.user, request.params.id));
}

export async function handleQuickTaskFromConversation(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof quickTaskBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(
      await quickTaskFromConversationService(
        session.user,
        request.params.id,
        request.body,
      ),
    );
}

export async function handleQuickStageFromConversation(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof quickStageBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await quickStageFromConversationService(
        session.user,
        request.params.id,
        request.body,
        getClientIp(request),
      ),
    );
}

export async function handleSimulateCustomerReply(
  request: FastifyRequest<{
    Params: z.infer<typeof conversationIdParamsSchema>;
    Body: z.infer<typeof simulateCustomerReplyBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await simulateCustomerReplyService(
        session.user,
        request.params.id,
        request.body,
      ),
    );
}

export async function handleListSavedReplies(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listSavedRepliesService(session.user));
}

export async function handleCreateSavedReply(
  request: FastifyRequest<{
    Body: z.infer<typeof createSavedReplyBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(await createSavedReplyService(session.user, request.body));
}

export async function handleUpdateSavedReply(
  request: FastifyRequest<{
    Params: z.infer<typeof savedReplyIdParamsSchema>;
    Body: z.infer<typeof updateSavedReplyBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateSavedReplyService(
        session.user,
        request.params.id,
        request.body,
      ),
    );
}

export async function handleDeleteSavedReply(
  request: FastifyRequest<{
    Params: z.infer<typeof savedReplyIdParamsSchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await deleteSavedReplyService(session.user, request.params.id));
}

export async function handleListTemplates(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply.status(200).send(await listTemplatesService(session.user));
}

export async function handleCreateTemplate(
  request: FastifyRequest<{ Body: z.infer<typeof createTemplateBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(201)
    .send(await createTemplateService(session.user, request.body));
}

export async function handleUpdateTemplate(
  request: FastifyRequest<{
    Params: z.infer<typeof templateIdParamsSchema>;
    Body: z.infer<typeof updateTemplateBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await updateTemplateService(
        session.user,
        request.params.id,
        request.body,
      ),
    );
}

export async function handleDeleteTemplate(
  request: FastifyRequest<{
    Params: z.infer<typeof templateIdParamsSchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await deleteTemplateService(session.user, request.params.id));
}

export async function handleShareBrochure(
  request: FastifyRequest<{
    Body: z.infer<typeof shareBrochureBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(
      await shareBrochureOnWhatsappService(
        session.user,
        request.body,
        getClientIp(request),
      ),
    );
}
