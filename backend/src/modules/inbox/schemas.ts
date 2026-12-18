import { z } from "zod";
import { safeOptionalFreeText } from "../governance/pii.js";
import {
  createTaskBodySchema,
  leadStageSchema,
} from "../leads/schemas.js";

export const inboxChannelSchema = z.enum([
  "whatsapp",
  "instagram",
  "messenger",
]);

export const conversationStatusSchema = z.enum(["open", "closed"]);

export const messageDirectionSchema = z.enum([
  "inbound",
  "outbound",
  "internal_note",
]);

export const messageKindSchema = z.enum([
  "text",
  "template",
  "internal_note",
  "system",
]);

export const messageStatusSchema = z.enum([
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
]);

export const templateCategorySchema = z.enum([
  "marketing",
  "utility",
  "authentication",
]);

export const templateLanguageSchema = z.enum(["en", "kn", "hi"]);

export const inboxScopeSchema = z.enum([
  "all",
  "unassigned",
  "mine",
  "needs_reply",
  "unread",
]);

export const conversationIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const leadIdParamsSchema = z.object({
  leadId: z.string().uuid(),
});

export const templateIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const savedReplyIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listConversationsQuerySchema = z.object({
  scope: inboxScopeSchema.default("all"),
  channel: inboxChannelSchema.optional(),
  status: conversationStatusSchema.optional(),
  q: z.string().trim().max(120).optional(),
  cursor: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const listMessagesQuerySchema = z.object({
  cursor: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const serviceWindowSchema = z.object({
  hasInbound: z.boolean(),
  isOpen: z.boolean(),
  expiresAt: z.string().nullable(),
  remainingSeconds: z.number().int().nonnegative(),
});

export const inboxContactSummarySchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  isMasked: z.boolean(),
  isDemoSeed: z.boolean(),
});

export const conversationListItemSchema = z.object({
  id: z.string().uuid(),
  channel: inboxChannelSchema,
  adapterMode: z.enum(["live", "simulated", "not_connected"]),
  status: conversationStatusSchema,
  leadId: z.string().uuid().nullable(),
  leadName: z.string().nullable(),
  leadStage: leadStageSchema.nullable(),
  contact: inboxContactSummarySchema,
  assignedUserId: z.string().nullable(),
  assignedUserName: z.string().nullable(),
  lastInboundAt: z.string().nullable(),
  lastMessageAt: z.string(),
  lastMessagePreview: z.string().nullable(),
  lastMessageDirection: messageDirectionSchema.nullable(),
  unreadMessagesCount: z.number().int().nonnegative(),
  needsReply: z.boolean(),
  serviceWindow: serviceWindowSchema,
});

export const listConversationsResponseSchema = z.object({
  serverNow: z.string(),
  totalUnreadConversations: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  items: z.array(conversationListItemSchema),
});

export const unreadCountResponseSchema = z.object({
  unreadConversations: z.number().int().nonnegative(),
  unreadMessages: z.number().int().nonnegative(),
});

export const inboxMessageItemSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  channel: inboxChannelSchema,
  direction: messageDirectionSchema,
  kind: messageKindSchema,
  status: messageStatusSchema,
  body: z.string(),
  templateId: z.string().uuid().nullable(),
  templateName: z.string().nullable(),
  renderedVariables: z.record(z.string(), z.unknown()).nullable(),
  providerMessageId: z.string().nullable(),
  clientMessageId: z.string().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  sentByUserId: z.string().nullable(),
  sentByUserName: z.string().nullable(),
  isSimulated: z.boolean(),
  sentAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});

export const inboxTemplateItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  category: templateCategorySchema,
  language: templateLanguageSchema,
  body: z.string(),
  variables: z.array(z.string()),
  isReraRequired: z.boolean(),
  needsNativeReview: z.boolean(),
  providerTemplateName: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const inboxLeadContextSchema = z.object({
  leadId: z.string().uuid(),
  fullName: z.string(),
  stage: leadStageSchema,
  lostReason: z.string().nullable(),
  score: z.number().int(),
  scoreBand: z.enum(["hot", "warm", "cold"]),
  scoreReasons: z.array(z.string()),
  ownerId: z.string().nullable(),
  ownerName: z.string().nullable(),
  locality: z.string().nullable(),
  preferredLanguage: templateLanguageSchema,
  budgetMinInr: z.number().nullable(),
  budgetMaxInr: z.number().nullable(),
  source: z.string(),
  projectId: z.string().uuid().nullable(),
  projectName: z.string().nullable(),
  projectReraStatus: z.enum(["registered", "not_applicable"]).nullable(),
  projectReraNumber: z.string().nullable(),
  projectReraDeclaration: z.string().nullable(),
  campaignName: z.string().nullable(),
  utmSummary: z.string().nullable(),
  consentStatus: z.enum([
    "granted",
    "legacy_unverified",
    "revoked",
    "missing",
  ]),
  marketingConsentAllowed: z.boolean(),
  marketingConsentReason: z.string().nullable(),
  enquiryConsentAllowed: z.boolean(),
  enquiryConsentReason: z.string().nullable(),
  heldPlots: z.array(
    z.object({
      holdId: z.string().uuid(),
      assetLabel: z.string(),
      expiresAt: z.string(),
    }),
  ),
  interestedPlots: z.array(
    z.object({
      id: z.string().uuid(),
      plotNumber: z.string(),
      areaSqft: z.number(),
      status: z.string(),
    }),
  ),
  tasks: z.array(
    z.object({
      id: z.string().uuid(),
      title: z.string(),
      taskType: z.string(),
      status: z.string(),
      dueAt: z.string(),
      assignedToName: z.string().nullable(),
    }),
  ),
});

export const conversationDetailResponseSchema = z.object({
  serverNow: z.string(),
  isDemoMode: z.boolean(),
  conversation: conversationListItemSchema,
  leadContext: inboxLeadContextSchema.nullable(),
  messages: z.array(inboxMessageItemSchema),
  nextMessageCursor: z.string().nullable(),
  hasMoreMessages: z.boolean(),
  assignableUsers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.string(),
    }),
  ),
});

export const sendTextMessageBodySchema = z.object({
  body: z.string().trim().min(1).max(4096),
  clientMessageId: z.string().trim().min(4).max(120).optional(),
});

export const sendTemplateMessageBodySchema = z.object({
  templateId: z.string().uuid(),
  variables: z.record(z.string(), z.string()).default({}),
  projectId: z.string().uuid().optional(),
  clientMessageId: z.string().trim().min(4).max(120).optional(),
});

export const shareBrochureBodySchema = z.object({
  leadId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  plotLabel: z.string().trim().max(120).optional(),
  language: z.enum(["en", "kn"]).optional(),
  clientMessageId: z.string().trim().min(4).max(120).optional(),
});

export const addInternalNoteBodySchema = z.object({
  body: z.string().trim().min(1).max(4096),
});

export const assignConversationBodySchema = z.object({
  assignedUserId: z.string().trim().min(1).nullable(),
});

export const updateConversationStatusBodySchema = z.object({
  status: conversationStatusSchema,
});

export const quickStageBodySchema = z.object({
  stage: leadStageSchema,
  lostReason: z.string().trim().max(200).refine(safeOptionalFreeText, "Do not enter personal data").optional().nullable(),
  lostNote: z.string().trim().max(1000).refine(safeOptionalFreeText, "Do not enter personal data").optional().nullable(),
});

export const quickTaskBodySchema = createTaskBodySchema;

export const simulateCustomerReplyBodySchema = z.object({
  language: z.enum(["en", "kn", "hi", "hinglish"]).default("en"),
  body: z.string().trim().min(1).max(1000).optional(),
});

export const sendMessageResponseSchema = z.object({
  ok: z.boolean(),
  deduplicated: z.boolean(),
  message: inboxMessageItemSchema,
  serviceWindow: serviceWindowSchema,
});

export const savedReplyItemSchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().nullable(),
  isShared: z.boolean(),
  title: z.string(),
  body: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const createSavedReplyBodySchema = z.object({
  title: z.string().trim().min(2).max(80),
  body: z.string().trim().min(2).max(4096),
  isShared: z.boolean().default(false),
});

export const updateSavedReplyBodySchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  body: z.string().trim().min(2).max(4096).optional(),
});

export const createTemplateBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: templateCategorySchema,
  language: templateLanguageSchema,
  body: z.string().trim().min(5).max(1024),
  variables: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  isReraRequired: z.boolean().default(false),
  needsNativeReview: z.boolean().default(false),
  providerTemplateName: z.string().trim().max(120).optional().nullable(),
});

export const updateTemplateBodySchema = createTemplateBodySchema.partial();
