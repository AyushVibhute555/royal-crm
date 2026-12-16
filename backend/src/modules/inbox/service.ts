import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { progressSimulatedStatuses, getInboxChannelAdapter } from "../../integrations/inbox/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import {
  createLeadTaskService,
  updateLeadService,
} from "../leads/service.js";
import {
  assertConversationWriteAccess,
  mapMessageToResponse,
} from "./send.service.js";
import {
  countUnreadInboxForUserRepo,
  ensureLeadConversationRepo,
  findConversationDetailRowRepo,
  listAssignableStaffRepo,
  listConversationMessagesRepo,
  listConversationsRepo,
  loadInboxLeadContextRepo,
  upsertConversationReadRepo,
} from "./repository.js";
import {
  evaluateConsentForMessage,
  evaluateServiceWindow,
  InboxRuleError,
} from "./rules.js";
import { serializeInboxContactForRole } from "./serializers.js";
import {
  createMessageTemplateRepo,
  createSavedReplyRepo,
  deleteMessageTemplateRepo,
  deleteSavedReplyRepo,
  findMessageTemplateByIdRepo,
  findSavedReplyByIdRepo,
  listMessageTemplatesRepo,
  listSavedRepliesRepo,
  updateMessageTemplateRepo,
  updateSavedReplyRepo,
} from "./templates.repository.js";
import type {
  createSavedReplyBodySchema,
  createTemplateBodySchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  quickStageBodySchema,
  quickTaskBodySchema,
  updateSavedReplyBodySchema,
  updateTemplateBodySchema,
} from "./schemas.js";

function assertInboxReadAccess(user: AuthUserContext) {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  if (user.role === "marketing") {
    throw new AuthorizationError(
      "Marketing role does not have access to Inbox",
      403,
    );
  }
  return {
    orgId: user.orgId,
    ownerOnlyUserId: user.role === "agent" ? user.id : null,
  };
}

function serializeConversationSummary(params: {
  row: Awaited<ReturnType<typeof listConversationsRepo>>["rows"][number];
  role: AuthUserContext["role"];
  now: Date;
}) {
  const { row, role, now } = params;
  const adapter = getInboxChannelAdapter(row.conv.channel);
  const serviceWindow = evaluateServiceWindow(row.conv.lastInboundAt, now);

  return {
    id: row.conv.id,
    channel: row.conv.channel,
    adapterMode: adapter.mode(),
    status: row.conv.status,
    leadId: row.conv.leadId,
    leadName: row.lead?.fullName ?? null,
    leadStage: row.lead?.stage ?? null,
    contact: serializeInboxContactForRole(
      {
        id: row.contact.id,
        fullName: row.contact.fullName,
        phone: row.contact.primaryPhoneE164,
        email: row.contact.email,
        isDemoSeed: row.contact.isDemoSeed,
      },
      role,
    ),
    assignedUserId: row.conv.assignedToId,
    assignedUserName: row.assigneeName,
    lastInboundAt: row.conv.lastInboundAt
      ? row.conv.lastInboundAt.toISOString()
      : null,
    lastMessageAt: row.conv.lastMessageAt.toISOString(),
    lastMessagePreview: row.conv.lastMessagePreview,
    lastMessageDirection: row.lastMessageDirection,
    unreadMessagesCount: Number(row.unreadMessagesCount ?? 0),
    needsReply:
      row.conv.status === "open" && row.lastMessageDirection === "inbound",
    serviceWindow,
  };
}

export async function getUnreadCountService(user: AuthUserContext) {
  const { orgId, ownerOnlyUserId } = assertInboxReadAccess(user);
  return countUnreadInboxForUserRepo(orgId, user.id, ownerOnlyUserId);
}

export async function listConversationsService(
  user: AuthUserContext,
  query: z.infer<typeof listConversationsQuerySchema>,
) {
  const { orgId, ownerOnlyUserId } = assertInboxReadAccess(user);
  const now = new Date();
  const [listRes, unread] = await Promise.all([
    listConversationsRepo({
      orgId,
      userId: user.id,
      ownerOnlyUserId,
      scope: query.scope,
      channel: query.channel,
      status: query.status,
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
    }),
    countUnreadInboxForUserRepo(orgId, user.id, ownerOnlyUserId),
  ]);

  return {
    serverNow: now.toISOString(),
    totalUnreadConversations: unread.unreadConversations,
    nextCursor: listRes.nextCursor,
    hasMore: listRes.hasMore,
    items: listRes.rows.map((row) =>
      serializeConversationSummary({ row, role: user.role, now }),
    ),
  };
}

export async function getConversationDetailService(
  user: AuthUserContext,
  conversationId: string,
  msgQuery: z.infer<typeof listMessagesQuerySchema>,
) {
  const { orgId } = assertInboxReadAccess(user);
  const now = new Date();
  const row = await findConversationDetailRowRepo(orgId, conversationId, user.id);

  if (!row) {
    throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
  }
  if (user.role === "agent" && row.lead?.ownerId !== user.id) {
    throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
  }

  // Lazy conditional progression (`sent -> delivered -> read`) for simulated messages
  await progressSimulatedStatuses(orgId, conversationId, now);

  const [msgRes, leadBundle, assignableUsers] = await Promise.all([
    listConversationMessagesRepo({
      orgId,
      conversationId,
      cursor: msgQuery.cursor,
      limit: msgQuery.limit,
    }),
    row.conv.leadId
      ? loadInboxLeadContextRepo(orgId, row.conv.leadId)
      : Promise.resolve(null),
    listAssignableStaffRepo(orgId),
  ]);

  let leadContext = null;
  if (leadBundle) {
    const l = leadBundle.row.lead;
    const p = leadBundle.row.project;
    const marketingCheck = evaluateConsentForMessage({
      messageKind: "template",
      templateCategory: "marketing",
      consents: leadBundle.consentRows,
    });
    const enquiryCheck = evaluateConsentForMessage({
      messageKind: "text",
      consents: leadBundle.consentRows,
    });

    const latestConsent = leadBundle.consentRows[0];
    const utmParts = [l.utmSource, l.utmMedium, l.utmCampaign, l.utmContent]
      .filter(Boolean)
      .join(" / ");

    leadContext = {
      leadId: l.id,
      fullName: l.fullName,
      stage: l.stage,
      lostReason: l.lostReason,
      score: l.score,
      scoreBand: l.scoreBand,
      scoreReasons: l.scoreReasons,
      ownerId: l.ownerId,
      ownerName: leadBundle.row.ownerName,
      locality: l.locality,
      preferredLanguage: l.preferredLanguage,
      budgetMinInr: l.budgetMinInr ? Number(l.budgetMinInr) : null,
      budgetMaxInr: l.budgetMaxInr ? Number(l.budgetMaxInr) : null,
      source: l.source,
      projectId: l.projectId,
      projectName: p?.name ?? null,
      projectReraStatus: p?.reraStatus ?? null,
      projectReraNumber: p?.reraNumber ?? null,
      projectReraDeclaration: p?.reraDeclaration ?? null,
      campaignName: leadBundle.row.campaignName,
      utmSummary: utmParts || null,
      consentStatus: (latestConsent?.status ?? "missing") as
        | "granted"
        | "legacy_unverified"
        | "revoked"
        | "missing",
      marketingConsentAllowed: marketingCheck.allowed,
      marketingConsentReason: marketingCheck.reason,
      enquiryConsentAllowed: enquiryCheck.allowed,
      enquiryConsentReason: enquiryCheck.reason,
      heldPlots: leadBundle.holdRows.map((h) => ({
        holdId: h.holdId,
        assetLabel: h.plotNumber
          ? `Plot ${h.plotNumber}`
          : h.surveyNumber
            ? `Survey ${h.surveyNumber}`
            : "Held Asset",
        expiresAt: h.expiresAt.toISOString(),
      })),
      interestedPlots: leadBundle.plotRows.map((pl) => ({
        id: pl.id,
        plotNumber: pl.plotNumber,
        areaSqft: pl.areaSqft,
        status: pl.status,
      })),
      tasks: leadBundle.taskRows.map((t) => ({
        id: t.id,
        title: t.title,
        taskType: t.taskType,
        status: t.status,
        dueAt: t.dueAt.toISOString(),
        assignedToName: t.assignedToName,
      })),
    };
  }

  return {
    serverNow: now.toISOString(),
    isDemoMode: getEnv().DEMO_MODE,
    conversation: serializeConversationSummary({ row, role: user.role, now }),
    leadContext,
    messages: msgRes.items.map(mapMessageToResponse),
    nextMessageCursor: msgRes.nextCursor,
    hasMoreMessages: msgRes.hasMore,
    assignableUsers,
  };
}

export async function getOrCreateLeadConversationService(
  user: AuthUserContext,
  leadId: string,
  msgQuery: z.infer<typeof listMessagesQuerySchema>,
) {
  const { orgId } = assertInboxReadAccess(user);
  const convId = await ensureLeadConversationRepo(orgId, leadId);
  if (!convId) {
    throw new InboxRuleError("NOT_FOUND", "Lead not found", 404);
  }
  return getConversationDetailService(user, convId, msgQuery);
}

export async function markConversationReadService(
  user: AuthUserContext,
  conversationId: string,
) {
  const { orgId } = await assertConversationWriteAccess(user, conversationId);
  await upsertConversationReadRepo(orgId, user.id, conversationId, new Date());
  return { ok: true };
}

export async function quickTaskFromConversationService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof quickTaskBodySchema>,
) {
  const { conv } = await assertConversationWriteAccess(user, conversationId);
  if (!conv.leadId) {
    throw new InboxRuleError(
      "LEAD_NOT_LINKED",
      "Conversation is not linked to a lead",
      400,
    );
  }
  return createLeadTaskService(user, conv.leadId, body);
}

export async function quickStageFromConversationService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof quickStageBodySchema>,
  ipAddress: string | null,
) {
  const { conv } = await assertConversationWriteAccess(user, conversationId);
  if (!conv.leadId) {
    throw new InboxRuleError(
      "LEAD_NOT_LINKED",
      "Conversation is not linked to a lead",
      400,
    );
  }
  return updateLeadService(
    user,
    conv.leadId,
    {
      stage: body.stage,
      lostReason: body.lostReason,
      lostNote: body.lostNote,
    },
    ipAddress,
  );
}

export async function listSavedRepliesService(user: AuthUserContext) {
  const { orgId } = assertInboxReadAccess(user);
  const rows = await listSavedRepliesRepo(orgId, user.id);
  return {
    items: rows.map((r) => ({
      id: r.id,
      ownerUserId: r.ownerUserId,
      isShared: r.ownerUserId === null,
      title: r.title,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  };
}

export async function createSavedReplyService(
  user: AuthUserContext,
  body: z.infer<typeof createSavedReplyBodySchema>,
) {
  const { orgId } = assertInboxReadAccess(user);
  const wantsShared =
    body.isShared && (user.role === "owner_admin" || user.role === "manager");
  const created = await createSavedReplyRepo({
    orgId,
    ownerUserId: wantsShared ? null : user.id,
    title: body.title,
    body: body.body,
  });
  return {
    id: created.id,
    ownerUserId: created.ownerUserId,
    isShared: created.ownerUserId === null,
    title: created.title,
    body: created.body,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateSavedReplyService(
  user: AuthUserContext,
  replyId: string,
  body: z.infer<typeof updateSavedReplyBodySchema>,
) {
  const { orgId } = assertInboxReadAccess(user);
  const existing = await findSavedReplyByIdRepo(orgId, replyId);
  if (!existing) {
    throw new InboxRuleError("NOT_FOUND", "Saved reply not found", 404);
  }
  const canEdit =
    existing.ownerUserId === user.id ||
    user.role === "owner_admin" ||
    user.role === "manager";
  if (!canEdit) {
    throw new AuthorizationError("Cannot edit another user's saved reply", 403);
  }
  const updated = await updateSavedReplyRepo(orgId, replyId, body);
  return {
    id: updated!.id,
    ownerUserId: updated!.ownerUserId,
    isShared: updated!.ownerUserId === null,
    title: updated!.title,
    body: updated!.body,
    createdAt: updated!.createdAt.toISOString(),
    updatedAt: updated!.updatedAt.toISOString(),
  };
}

export async function deleteSavedReplyService(
  user: AuthUserContext,
  replyId: string,
) {
  const { orgId } = assertInboxReadAccess(user);
  const existing = await findSavedReplyByIdRepo(orgId, replyId);
  if (!existing) {
    throw new InboxRuleError("NOT_FOUND", "Saved reply not found", 404);
  }
  const canDelete =
    existing.ownerUserId === user.id ||
    user.role === "owner_admin" ||
    user.role === "manager";
  if (!canDelete) {
    throw new AuthorizationError(
      "Cannot delete another user's saved reply",
      403,
    );
  }
  await deleteSavedReplyRepo(orgId, replyId);
  return { ok: true };
}

function serializeTemplate(row: typeof import("../../db/schema/inbox.js").messageTemplates.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    language: row.language,
    body: row.body,
    variables: row.variables,
    isReraRequired: row.isReraRequired,
    needsNativeReview: row.needsNativeReview,
    providerTemplateName: row.providerTemplateName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listTemplatesService(user: AuthUserContext) {
  const { orgId } = assertInboxReadAccess(user);
  const rows = await listMessageTemplatesRepo(orgId);
  return { items: rows.map(serializeTemplate) };
}

function assertTemplateAdmin(user: AuthUserContext) {
  const { orgId } = assertInboxReadAccess(user);
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Only Owner/Admin and Manager can manage message templates",
      403,
    );
  }
  return orgId;
}

export async function createTemplateService(
  user: AuthUserContext,
  body: z.infer<typeof createTemplateBodySchema>,
) {
  const orgId = assertTemplateAdmin(user);
  const created = await createMessageTemplateRepo({
    orgId,
    name: body.name,
    category: body.category,
    language: body.language,
    body: body.body,
    variables: body.variables,
    isReraRequired: body.isReraRequired,
    needsNativeReview: body.needsNativeReview,
    providerTemplateName: body.providerTemplateName ?? null,
  });
  return serializeTemplate(created);
}

export async function updateTemplateService(
  user: AuthUserContext,
  templateId: string,
  body: z.infer<typeof updateTemplateBodySchema>,
) {
  const orgId = assertTemplateAdmin(user);
  const existing = await findMessageTemplateByIdRepo(orgId, templateId);
  if (!existing) {
    throw new InboxRuleError("NOT_FOUND", "Template not found", 404);
  }
  const updated = await updateMessageTemplateRepo(orgId, templateId, body);
  return serializeTemplate(updated!);
}

export async function deleteTemplateService(
  user: AuthUserContext,
  templateId: string,
) {
  const orgId = assertTemplateAdmin(user);
  const ok = await deleteMessageTemplateRepo(orgId, templateId);
  if (!ok) {
    throw new InboxRuleError("NOT_FOUND", "Template not found", 404);
  }
  return { ok: true };
}
