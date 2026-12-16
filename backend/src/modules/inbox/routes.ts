import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleAddInternalNote,
  handleAssignConversation,
  handleCreateSavedReply,
  handleCreateTemplate,
  handleDeleteSavedReply,
  handleDeleteTemplate,
  handleGetConversationDetail,
  handleGetLeadConversation,
  handleGetUnreadCount,
  handleListConversations,
  handleListSavedReplies,
  handleListTemplates,
  handleMarkConversationRead,
  handleQuickStageFromConversation,
  handleQuickTaskFromConversation,
  handleSendTemplateMessage,
  handleSendTextMessage,
  handleShareBrochure,
  handleSimulateCustomerReply,
  handleUpdateConversationStatus,
  handleUpdateSavedReply,
  handleUpdateTemplate,
} from "./controller.js";
import {
  addInternalNoteBodySchema,
  assignConversationBodySchema,
  conversationDetailResponseSchema,
  conversationIdParamsSchema,
  createSavedReplyBodySchema,
  createTemplateBodySchema,
  inboxMessageItemSchema,
  inboxTemplateItemSchema,
  leadIdParamsSchema,
  listConversationsQuerySchema,
  listConversationsResponseSchema,
  listMessagesQuerySchema,
  quickStageBodySchema,
  quickTaskBodySchema,
  savedReplyIdParamsSchema,
  savedReplyItemSchema,
  sendMessageResponseSchema,
  sendTemplateMessageBodySchema,
  sendTextMessageBodySchema,
  shareBrochureBodySchema,
  simulateCustomerReplyBodySchema,
  templateIdParamsSchema,
  unreadCountResponseSchema,
  updateConversationStatusBodySchema,
  updateSavedReplyBodySchema,
  updateTemplateBodySchema,
} from "./schemas.js";

function rateLimitKeyBySession(req: FastifyRequest): string {
  const cookieHeader = req.headers.cookie;
  if (typeof cookieHeader === "string" && cookieHeader.trim()) {
    return `inbox-send:${cookieHeader.slice(0, 120)}`;
  }
  return `inbox-send:${req.ip}`;
}

export async function registerInboxRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/inbox/unread-count",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Per-user unread inbox conversation & message counts",
        response: { 200: unreadCountResponseSchema },
      },
    },
    handleGetUnreadCount,
  );

  typed.get(
    "/api/inbox/conversations",
    {
      schema: {
        tags: ["Inbox"],
        summary: "List conversations with filters, search & cursor pagination",
        querystring: listConversationsQuerySchema,
        response: { 200: listConversationsResponseSchema },
      },
    },
    handleListConversations,
  );

  typed.get(
    "/api/inbox/conversations/:id",
    {
      schema: {
        tags: ["Inbox"],
        summary:
          "Conversation detail, lead context, service window, and cursor-paginated messages",
        params: conversationIdParamsSchema,
        querystring: listMessagesQuerySchema,
        response: { 200: conversationDetailResponseSchema },
      },
    },
    handleGetConversationDetail,
  );

  typed.get(
    "/api/inbox/leads/:leadId/conversation",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Fetch or initialize conversation thread for a lead detail view",
        params: leadIdParamsSchema,
        querystring: listMessagesQuerySchema,
        response: { 200: conversationDetailResponseSchema },
      },
    },
    handleGetLeadConversation,
  );

  typed.post(
    "/api/inbox/conversations/:id/messages/text",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: rateLimitKeyBySession,
        },
      },
      schema: {
        tags: ["Inbox"],
        summary:
          "Send plain-text reply (enforces 24h window, prior inbound, consent & clientMessageId idempotency)",
        params: conversationIdParamsSchema,
        body: sendTextMessageBodySchema,
        response: { 200: sendMessageResponseSchema },
      },
    },
    handleSendTextMessage,
  );

  typed.post(
    "/api/inbox/conversations/:id/messages/template",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: rateLimitKeyBySession,
        },
      },
      schema: {
        tags: ["Inbox"],
        summary:
          "Send approved template message (enforces RERA footer, consent gate & clientMessageId idempotency)",
        params: conversationIdParamsSchema,
        body: sendTemplateMessageBodySchema,
        response: { 200: sendMessageResponseSchema },
      },
    },
    handleSendTemplateMessage,
  );

  typed.post(
    "/api/inbox/conversations/:id/notes",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Add staff-only internal note (never transmitted via channel adapter)",
        params: conversationIdParamsSchema,
        body: addInternalNoteBodySchema,
        response: {
          201: z.object({ ok: z.boolean(), message: inboxMessageItemSchema }),
        },
      },
    },
    handleAddInternalNote,
  );

  typed.post(
    "/api/inbox/conversations/:id/assign",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Assign or unassign conversation (Owner/Manager only, audited)",
        params: conversationIdParamsSchema,
        body: assignConversationBodySchema,
        response: {
          200: z.object({
            ok: z.boolean(),
            assignedUserId: z.string().nullable(),
          }),
        },
      },
    },
    handleAssignConversation,
  );

  typed.post(
    "/api/inbox/conversations/:id/status",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Close or reopen conversation (audited)",
        params: conversationIdParamsSchema,
        body: updateConversationStatusBodySchema,
        response: {
          200: z.object({ ok: z.boolean(), status: z.enum(["open", "closed"]) }),
        },
      },
    },
    handleUpdateConversationStatus,
  );

  typed.post(
    "/api/inbox/conversations/:id/read",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Mark conversation read for current user",
        params: conversationIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleMarkConversationRead,
  );

  typed.post(
    "/api/inbox/conversations/:id/tasks",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Create follow-up task for the linked lead from Inbox",
        params: conversationIdParamsSchema,
        body: quickTaskBodySchema,
        response: { 201: z.record(z.string(), z.unknown()) },
      },
    },
    handleQuickTaskFromConversation,
  );

  typed.patch(
    "/api/inbox/conversations/:id/stage",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Update linked lead stage from Inbox (enforces Lost/Booked guards)",
        params: conversationIdParamsSchema,
        body: quickStageBodySchema,
        response: { 200: z.record(z.string(), z.unknown()) },
      },
    },
    handleQuickStageFromConversation,
  );

  typed.post(
    "/api/inbox/conversations/:id/simulate-reply",
    {
      schema: {
        tags: ["Inbox"],
        summary:
          "DEMO_MODE + Owner only: simulate an inbound customer reply in EN, KN, HI, or Hinglish",
        params: conversationIdParamsSchema,
        body: simulateCustomerReplyBodySchema,
        response: { 200: sendMessageResponseSchema },
      },
    },
    handleSimulateCustomerReply,
  );

  typed.get(
    "/api/inbox/saved-replies",
    {
      schema: {
        tags: ["Inbox"],
        summary: "List shared & personal saved quick replies",
        response: { 200: z.object({ items: z.array(savedReplyItemSchema) }) },
      },
    },
    handleListSavedReplies,
  );

  typed.post(
    "/api/inbox/saved-replies",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Create saved reply",
        body: createSavedReplyBodySchema,
        response: { 201: savedReplyItemSchema },
      },
    },
    handleCreateSavedReply,
  );

  typed.patch(
    "/api/inbox/saved-replies/:id",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Update saved reply",
        params: savedReplyIdParamsSchema,
        body: updateSavedReplyBodySchema,
        response: { 200: savedReplyItemSchema },
      },
    },
    handleUpdateSavedReply,
  );

  typed.delete(
    "/api/inbox/saved-replies/:id",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Delete saved reply",
        params: savedReplyIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleDeleteSavedReply,
  );

  typed.get(
    "/api/inbox/templates",
    {
      schema: {
        tags: ["Inbox"],
        summary: "List EN/KN WhatsApp & Inbox message templates",
        response: { 200: z.object({ items: z.array(inboxTemplateItemSchema) }) },
      },
    },
    handleListTemplates,
  );

  typed.post(
    "/api/inbox/templates",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Create message template (Owner/Manager only)",
        body: createTemplateBodySchema,
        response: { 201: inboxTemplateItemSchema },
      },
    },
    handleCreateTemplate,
  );

  typed.patch(
    "/api/inbox/templates/:id",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Update message template (Owner/Manager only)",
        params: templateIdParamsSchema,
        body: updateTemplateBodySchema,
        response: { 200: inboxTemplateItemSchema },
      },
    },
    handleUpdateTemplate,
  );

  typed.delete(
    "/api/inbox/templates/:id",
    {
      schema: {
        tags: ["Inbox"],
        summary: "Delete message template (Owner/Manager only)",
        params: templateIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleDeleteTemplate,
  );

  typed.post(
    "/api/inbox/share-brochure",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: rateLimitKeyBySession,
        },
      },
      schema: {
        tags: ["Inbox"],
        summary:
          "Share project brochure on WhatsApp for a lead (uses Brochure template with RERA & consent checks)",
        body: shareBrochureBodySchema,
        response: {
          200: sendMessageResponseSchema.extend({
            conversationId: z.string().uuid(),
          }),
        },
      },
    },
    handleShareBrochure,
  );
}
