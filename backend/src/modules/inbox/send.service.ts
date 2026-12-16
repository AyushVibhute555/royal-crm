import { and, desc, eq } from "drizzle-orm";
import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  consentRecords,
  contactIdentities,
  contacts,
  conversationReads,
  conversations,
  leads,
  messages,
  messageTemplates,
  projects,
  users,
} from "../../db/schema/index.js";
import { getInboxChannelAdapter } from "../../integrations/inbox/index.js";
import { safeTriggerAutomations } from "../../automation/index.js";
import { isRecipientAllowlisted } from "../../integrations/whatsapp/index.js";
import { recordAuditLog } from "../audit/service.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import {
  assertDemoContactNotDispatchedLive,
  applyTemplateReraFooter,
  evaluateConsentForMessage,
  evaluateServiceWindow,
  InboxRuleError,
  MAX_FREE_TEXT_LENGTH,
  renderTemplateBody,
  sanitizePlainMessageText,
} from "./rules.js";
import {
  insertInboundNotificationTx,
  recordConversationLeadEventTx,
} from "./repository.js";
import type {
  addInternalNoteBodySchema,
  assignConversationBodySchema,
  sendTemplateMessageBodySchema,
  sendTextMessageBodySchema,
  simulateCustomerReplyBodySchema,
  updateConversationStatusBodySchema,
} from "./schemas.js";

const SCRIPTED_REPLIES: Record<
  "en" | "kn" | "hi" | "hinglish",
  readonly string[]
> = {
  en: [
    "Thanks for the details! Can we visit the layout this Saturday morning around 10:30 AM?",
    "Could you please share the East-facing 30x40 plot availability and price breakdown?",
  ],
  kn: [
    "ಧನ್ಯವಾದಗಳು, ಶನಿವಾರ ಬೆಳಿಗ್ಗೆ 10:30 ಕ್ಕೆ ಸೈಟ್ ವಿಸಿಟ್ ಮಾಡಬಹುದೇ?",
    "ದಯವಿಟ್ಟು ಪೂರ್ವ ಮುಖದ ನಿವೇಶನದ ದರ ಮತ್ತು RERA ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ.",
  ],
  hi: [
    "धन्यवाद! क्या हम इस रविवार सुबह 11 बजे साइट विज़िट के लिए आ सकते हैं?",
    "कृपया कोने वाले प्लॉट की उपलब्धता और कीमत की जानकारी भेजें।",
  ],
  hinglish: [
    "Thanks! Weekend pe Hebbal se cab pickup available rahega kya visit ke liye?",
    "East-facing 30x40 corner plot ka rate aur down payment schedule bhej dijiye.",
  ],
};

export function mapMessageToResponse(params: {
  msg: typeof messages.$inferSelect;
  senderName: string | null;
  templateName: string | null;
}) {
  const { msg, senderName, templateName } = params;
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    channel: msg.channel,
    direction: msg.direction,
    kind: msg.kind,
    status: msg.status,
    body: msg.body,
    templateId: msg.templateId,
    templateName,
    renderedVariables:
      msg.renderedVariables && typeof msg.renderedVariables === "object"
        ? (msg.renderedVariables as Record<string, unknown>)
        : null,
    providerMessageId: msg.providerMessageId,
    clientMessageId: msg.clientMessageId,
    errorCode: msg.errorCode,
    errorMessage: msg.errorMessage,
    sentByUserId: msg.senderUserId,
    sentByUserName: senderName,
    isSimulated:
      msg.providerMessageId?.startsWith("sim-") === true ||
      (msg.metadata !== null &&
        typeof msg.metadata === "object" &&
        (msg.metadata as Record<string, unknown>).simulated === true),
    sentAt: msg.sentAt ? msg.sentAt.toISOString() : null,
    deliveredAt: msg.deliveredAt ? msg.deliveredAt.toISOString() : null,
    readAt: msg.readAt ? msg.readAt.toISOString() : null,
    createdAt: msg.createdAt.toISOString(),
  };
}

export async function assertConversationWriteAccess(
  user: AuthUserContext,
  conversationId: string,
) {
  if (!user.orgId || user.role === "marketing") {
    throw new AuthorizationError(
      "Marketing role does not have access to Inbox.",
      403,
    );
  }
  const db = getDb();
  const [row] = await db
    .select({
      conv: conversations,
      leadOwnerId: leads.ownerId,
    })
    .from(conversations)
    .leftJoin(leads, eq(conversations.leadId, leads.id))
    .where(
      and(
        eq(conversations.orgId, user.orgId),
        eq(conversations.id, conversationId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
  }
  if (user.role === "agent" && row.leadOwnerId !== user.id) {
    throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
  }
  return { orgId: user.orgId, conv: row.conv };
}

export async function sendTextMessageService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof sendTextMessageBodySchema>,
  ipAddress: string | null,
) {
  const { orgId } = await assertConversationWriteAccess(user, conversationId);
  const cleanBody = sanitizePlainMessageText(body.body, MAX_FREE_TEXT_LENGTH);
  const db = getDb();

  const txResult = await db.transaction(async (tx) => {
    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)),
      )
      .for("update")
      .limit(1);

    if (!conv) {
      throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
    }

    if (body.clientMessageId) {
      const [existing] = await tx
        .select({
          msg: messages,
          senderName: users.name,
          templateName: messageTemplates.name,
        })
        .from(messages)
        .leftJoin(users, eq(messages.senderUserId, users.id))
        .leftJoin(messageTemplates, eq(messages.templateId, messageTemplates.id))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            eq(messages.clientMessageId, body.clientMessageId),
          ),
        )
        .limit(1);

      if (existing) {
        return {
          deduplicated: true,
          message: mapMessageToResponse(existing),
          serviceWindow: evaluateServiceWindow(conv.lastInboundAt, new Date()),
        };
      }
    }

    if (!conv.lastInboundAt) {
      throw new InboxRuleError(
        "FIRST_CONTACT_REQUIRES_TEMPLATE",
        "First outbound message without a customer inbound reply must use an approved template.",
        400,
      );
    }

    const now = new Date();
    const windowState = evaluateServiceWindow(conv.lastInboundAt, now);
    if (!windowState.isOpen) {
      throw new InboxRuleError(
        "SERVICE_WINDOW_EXPIRED",
        "The 24-hour customer service window has expired. Send an approved template instead.",
        400,
      );
    }

    const [contactRow] = await tx
      .select()
      .from(contacts)
      .where(eq(contacts.id, conv.contactId))
      .limit(1);

    if (!contactRow) {
      throw new InboxRuleError("NOT_FOUND", "Contact not found", 404);
    }

    const consents = await tx
      .select({ purpose: consentRecords.purpose, status: consentRecords.status })
      .from(consentRecords)
      .where(eq(consentRecords.contactId, conv.contactId))
      .orderBy(desc(consentRecords.consentedAt));

    const consentGate = evaluateConsentForMessage({
      messageKind: "text",
      consents,
    });
    if (!consentGate.allowed) {
      throw new InboxRuleError(
        consentGate.code ?? "CONSENT_BLOCKED",
        consentGate.reason ?? "Consent does not allow messaging this contact.",
        403,
      );
    }

    const adapter = getInboxChannelAdapter(conv.channel);
    assertDemoContactNotDispatchedLive({
      isDemoSeed: contactRow.isDemoSeed,
      adapterMode: adapter.mode(),
    });

    const [identity] = conv.contactIdentityId
      ? await tx
          .select({
            waId: contactIdentities.waId,
            bsuid: contactIdentities.bsuid,
          })
          .from(contactIdentities)
          .where(eq(contactIdentities.id, conv.contactIdentityId))
          .limit(1)
      : [];

    if (
      adapter.mode() === "live" &&
      !isRecipientAllowlisted({
        phoneE164: contactRow.primaryPhoneE164,
        waId: identity?.waId ?? null,
        bsuid: identity?.bsuid ?? null,
      })
    ) {
      throw new InboxRuleError(
        "RECIPIENT_NOT_ALLOWLISTED",
        "Recipient is not in WHATSAPP_ALLOWLIST. Add this phone number or BSUID to WHATSAPP_ALLOWLIST before sending live messages.",
        403,
      );
    }

    const sendRes = await adapter.send({
      orgId,
      conversationId,
      channel: conv.channel,
      recipientPhoneE164: contactRow.primaryPhoneE164,
      recipientWaId: identity?.waId ?? null,
      recipientBsuid: identity?.bsuid ?? null,
      isDemoSeed: contactRow.isDemoSeed,
      kind: "text",
      body: cleanBody,
    });

    const [inserted] = await tx
      .insert(messages)
      .values({
        orgId,
        conversationId,
        senderUserId: user.id,
        channel: conv.channel,
        direction: "outbound",
        kind: "text",
        status: sendRes.status,
        body: cleanBody,
        providerMessageId: sendRes.providerMessageId,
        errorCode: sendRes.errorCode ?? null,
        errorMessage: sendRes.errorMessage ?? null,
        clientMessageId: body.clientMessageId ?? null,
        sentAt: sendRes.status === "failed" ? null : sendRes.sentAt,
        metadata: { simulated: sendRes.mode === "simulated" },
      })
      .returning();

    await tx
      .update(conversations)
      .set({
        lastMessageAt: sendRes.sentAt,
        lastMessagePreview: cleanBody.slice(0, 140),
        updatedAt: now,
      })
      .where(eq(conversations.id, conversationId));

    if (conv.leadId) {
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, conv.leadId));
    }

    await tx
      .insert(conversationReads)
      .values({
        orgId,
        userId: user.id,
        conversationId,
        lastReadAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [conversationReads.userId, conversationReads.conversationId],
        set: { lastReadAt: now, updatedAt: now },
      });

    await recordConversationLeadEventTx(tx, {
      orgId,
      leadId: conv.leadId,
      actorId: user.id,
      eventType: "message_sent",
      summary: `Sent ${conv.channel} reply (${sendRes.mode})`,
      metadata: {
        conversationId,
        messageId: inserted!.id,
        channel: conv.channel,
        kind: "text",
      },
    });

    const [senderRow] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    return {
      deduplicated: false,
      message: mapMessageToResponse({
        msg: inserted!,
        senderName: senderRow?.name ?? null,
        templateName: null,
      }),
      serviceWindow: evaluateServiceWindow(conv.lastInboundAt, now),
      channel: conv.channel,
    };
  });

  if (!txResult.deduplicated) {
    // Metadata only — never record plaintext message bodies inside audit_logs
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "message_sent",
      targetType: "message",
      targetId: txResult.message.id,
      ipAddress,
      metadata: {
        conversationId,
        channel: txResult.channel,
        kind: "text",
        status: txResult.message.status,
        simulated: txResult.message.isSimulated,
      },
    });
  }

  return {
    ok: txResult.message.status !== "failed",
    deduplicated: txResult.deduplicated,
    message: txResult.message,
    serviceWindow: txResult.serviceWindow,
  };
}

export async function sendTemplateMessageService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof sendTemplateMessageBodySchema>,
  ipAddress: string | null,
) {
  const { orgId } = await assertConversationWriteAccess(user, conversationId);
  const db = getDb();

  const txResult = await db.transaction(async (tx) => {
    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)),
      )
      .for("update")
      .limit(1);

    if (!conv) {
      throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
    }

    if (body.clientMessageId) {
      const [existing] = await tx
        .select({
          msg: messages,
          senderName: users.name,
          templateName: messageTemplates.name,
        })
        .from(messages)
        .leftJoin(users, eq(messages.senderUserId, users.id))
        .leftJoin(messageTemplates, eq(messages.templateId, messageTemplates.id))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            eq(messages.clientMessageId, body.clientMessageId),
          ),
        )
        .limit(1);

      if (existing) {
        return {
          deduplicated: true,
          message: mapMessageToResponse(existing),
          serviceWindow: evaluateServiceWindow(conv.lastInboundAt, new Date()),
        };
      }
    }

    const [tpl] = await tx
      .select()
      .from(messageTemplates)
      .where(
        and(
          eq(messageTemplates.orgId, orgId),
          eq(messageTemplates.id, body.templateId),
        ),
      )
      .limit(1);

    if (!tpl) {
      throw new InboxRuleError("NOT_FOUND", "Message template not found", 404);
    }

    const [contactRow] = await tx
      .select()
      .from(contacts)
      .where(eq(contacts.id, conv.contactId))
      .limit(1);

    if (!contactRow) {
      throw new InboxRuleError("NOT_FOUND", "Contact not found", 404);
    }

    const consents = await tx
      .select({ purpose: consentRecords.purpose, status: consentRecords.status })
      .from(consentRecords)
      .where(eq(consentRecords.contactId, conv.contactId))
      .orderBy(desc(consentRecords.consentedAt));

    const consentGate = evaluateConsentForMessage({
      messageKind: "template",
      templateCategory: tpl.category,
      consents,
    });
    if (!consentGate.allowed) {
      throw new InboxRuleError(
        consentGate.code ?? "CONSENT_BLOCKED",
        consentGate.reason ?? "Consent does not allow sending this template.",
        403,
      );
    }

    const [leadWithProj] = conv.leadId
      ? await tx
          .select({
            leadName: leads.fullName,
            projectReraStatus: projects.reraStatus,
            projectReraNumber: projects.reraNumber,
            projectReraDeclaration: projects.reraDeclaration,
            projectName: projects.name,
          })
          .from(leads)
          .leftJoin(projects, eq(leads.projectId, projects.id))
          .where(eq(leads.id, conv.leadId))
          .limit(1)
      : [];

    const [overrideProject] = body.projectId
      ? await tx
          .select({
            reraStatus: projects.reraStatus,
            reraNumber: projects.reraNumber,
            reraDeclaration: projects.reraDeclaration,
            name: projects.name,
          })
          .from(projects)
          .where(and(eq(projects.orgId, orgId), eq(projects.id, body.projectId)))
          .limit(1)
      : [];

    const effectiveProject = overrideProject ?? (leadWithProj?.projectReraStatus
      ? {
          reraStatus: leadWithProj.projectReraStatus,
          reraNumber: leadWithProj.projectReraNumber,
          reraDeclaration: leadWithProj.projectReraDeclaration,
          name: leadWithProj.projectName,
        }
      : null);

    const mergedVars: Record<string, string> = {
      ...(leadWithProj?.leadName ? { lead_name: leadWithProj.leadName } : { lead_name: contactRow.fullName }),
      ...(effectiveProject?.name ? { project_name: effectiveProject.name } : {}),
      ...body.variables,
    };

    const rendered = renderTemplateBody({
      templateBody: tpl.body,
      requiredVariables: tpl.variables,
      variables: mergedVars,
    });

    const projectContext = effectiveProject
      ? {
          reraStatus: effectiveProject.reraStatus,
          reraNumber: effectiveProject.reraNumber,
          reraDeclaration: effectiveProject.reraDeclaration,
        }
      : null;

    const withRera = applyTemplateReraFooter({
      body: rendered.body,
      category: tpl.category,
      isReraRequired: tpl.isReraRequired,
      project: projectContext,
    });

    const adapter = getInboxChannelAdapter(conv.channel);
    assertDemoContactNotDispatchedLive({
      isDemoSeed: contactRow.isDemoSeed,
      adapterMode: adapter.mode(),
    });

    const now = new Date();
    const [identity] = conv.contactIdentityId
      ? await tx
          .select({
            waId: contactIdentities.waId,
            bsuid: contactIdentities.bsuid,
          })
          .from(contactIdentities)
          .where(eq(contactIdentities.id, conv.contactIdentityId))
          .limit(1)
      : [];

    if (
      adapter.mode() === "live" &&
      !isRecipientAllowlisted({
        phoneE164: contactRow.primaryPhoneE164,
        waId: identity?.waId ?? null,
        bsuid: identity?.bsuid ?? null,
      })
    ) {
      throw new InboxRuleError(
        "RECIPIENT_NOT_ALLOWLISTED",
        "Recipient is not in WHATSAPP_ALLOWLIST. Add this phone number or BSUID to WHATSAPP_ALLOWLIST before sending live messages.",
        403,
      );
    }

    const sendRes = await adapter.send({
      orgId,
      conversationId,
      channel: conv.channel,
      recipientPhoneE164: contactRow.primaryPhoneE164,
      recipientWaId: identity?.waId ?? null,
      recipientBsuid: identity?.bsuid ?? null,
      isDemoSeed: contactRow.isDemoSeed,
      kind: "template",
      body: withRera.body,
      templateName: tpl.providerTemplateName ?? tpl.name,
      language: tpl.language,
    });

    const variableSnapshot = {
      templateName: tpl.name,
      category: tpl.category,
      language: tpl.language,
      variables: rendered.resolvedVariables,
      reraFooter: withRera.reraFooterText,
    };

    const [inserted] = await tx
      .insert(messages)
      .values({
        orgId,
        conversationId,
        senderUserId: user.id,
        templateId: tpl.id,
        channel: conv.channel,
        direction: "outbound",
        kind: "template",
        status: sendRes.status,
        body: withRera.body,
        renderedVariables: variableSnapshot,
        providerMessageId: sendRes.providerMessageId,
        errorCode: sendRes.errorCode ?? null,
        errorMessage: sendRes.errorMessage ?? null,
        clientMessageId: body.clientMessageId ?? null,
        sentAt: sendRes.status === "failed" ? null : sendRes.sentAt,
        metadata: { simulated: sendRes.mode === "simulated" },
      })
      .returning();

    await tx
      .update(conversations)
      .set({
        lastMessageAt: sendRes.sentAt,
        lastMessagePreview: withRera.body.slice(0, 140),
        updatedAt: now,
      })
      .where(eq(conversations.id, conversationId));

    if (conv.leadId) {
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, conv.leadId));
    }

    await tx
      .insert(conversationReads)
      .values({
        orgId,
        userId: user.id,
        conversationId,
        lastReadAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [conversationReads.userId, conversationReads.conversationId],
        set: { lastReadAt: now, updatedAt: now },
      });

    await recordConversationLeadEventTx(tx, {
      orgId,
      leadId: conv.leadId,
      actorId: user.id,
      eventType: "message_sent",
      summary: `Sent ${conv.channel} template "${tpl.name}" (${sendRes.mode})`,
      metadata: {
        conversationId,
        messageId: inserted!.id,
        templateId: tpl.id,
        channel: conv.channel,
        kind: "template",
      },
    });

    const [senderRow] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    return {
      deduplicated: false,
      message: mapMessageToResponse({
        msg: inserted!,
        senderName: senderRow?.name ?? null,
        templateName: tpl.name,
      }),
      serviceWindow: evaluateServiceWindow(conv.lastInboundAt, now),
      channel: conv.channel,
      templateId: tpl.id,
    };
  });

  if (!txResult.deduplicated) {
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "message_sent",
      targetType: "message",
      targetId: txResult.message.id,
      ipAddress,
      metadata: {
        conversationId,
        channel: txResult.channel,
        kind: "template",
        status: txResult.message.status,
        templateId: txResult.templateId,
        simulated: txResult.message.isSimulated,
      },
    });
  }

  return {
    ok: txResult.message.status !== "failed",
    deduplicated: txResult.deduplicated,
    message: txResult.message,
    serviceWindow: txResult.serviceWindow,
  };
}

export async function addInternalNoteService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof addInternalNoteBodySchema>,
) {
  const { orgId, conv } = await assertConversationWriteAccess(user, conversationId);
  const cleanBody = sanitizePlainMessageText(body.body, MAX_FREE_TEXT_LENGTH);
  const db = getDb();
  const now = new Date();

  const [inserted] = await db
    .insert(messages)
    .values({
      orgId,
      conversationId,
      senderUserId: user.id,
      channel: conv.channel,
      direction: "internal_note",
      kind: "internal_note",
      status: "read",
      body: cleanBody,
      readAt: now,
    })
    .returning();

  const [senderRow] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  return {
    ok: true,
    message: mapMessageToResponse({
      msg: inserted!,
      senderName: senderRow?.name ?? null,
      templateName: null,
    }),
  };
}

export async function assignConversationService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof assignConversationBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, conv } = await assertConversationWriteAccess(user, conversationId);
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Only Owner/Admin and Manager can assign conversations",
      403,
    );
  }
  const db = getDb();
  if (body.assignedUserId) {
    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.orgId, orgId), eq(users.id, body.assignedUserId)))
      .limit(1);
    if (!targetUser) {
      throw new InboxRuleError("NOT_FOUND", "Assignee user not found", 404);
    }
  }

  await db
    .update(conversations)
    .set({ assignedToId: body.assignedUserId, updatedAt: new Date() })
    .where(and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "assignment",
    targetType: "conversation",
    targetId: conversationId,
    ipAddress,
    metadata: { from: conv.assignedToId, to: body.assignedUserId },
  });

  return { ok: true, assignedUserId: body.assignedUserId };
}

export async function updateConversationStatusService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof updateConversationStatusBodySchema>,
  ipAddress: string | null,
) {
  const { orgId } = await assertConversationWriteAccess(user, conversationId);
  const db = getDb();

  await db
    .update(conversations)
    .set({ status: body.status, updatedAt: new Date() })
    .where(and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action:
      body.status === "closed"
        ? "conversation_closed"
        : "conversation_reopened",
    targetType: "conversation",
    targetId: conversationId,
    ipAddress,
  });

  return { ok: true, status: body.status };
}

export async function simulateCustomerReplyService(
  user: AuthUserContext,
  conversationId: string,
  body: z.infer<typeof simulateCustomerReplyBodySchema>,
) {
  const env = getEnv();
  if (!env.DEMO_MODE) {
    throw new InboxRuleError("NOT_FOUND", "Not found", 404);
  }
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      "Only Owner/Admin can simulate customer replies",
      403,
    );
  }

  const orgId = user.orgId;
  const db = getDb();
  const now = new Date();
  const scripts = SCRIPTED_REPLIES[body.language];
  const textBody = body.body
    ? sanitizePlainMessageText(body.body, MAX_FREE_TEXT_LENGTH)
    : scripts[Math.floor(now.getTime() / 1000) % scripts.length]!;

  const result = await db.transaction(async (tx) => {
    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)),
      )
      .for("update")
      .limit(1);

    if (!conv) {
      throw new InboxRuleError("NOT_FOUND", "Conversation not found", 404);
    }

    const [contactRow] = await tx
      .select({ fullName: contacts.fullName })
      .from(contacts)
      .where(eq(contacts.id, conv.contactId))
      .limit(1);

    const [inserted] = await tx
      .insert(messages)
      .values({
        orgId,
        conversationId,
        channel: conv.channel,
        direction: "inbound",
        kind: "text",
        status: "read",
        body: textBody,
        providerMessageId: `sim-in-${conv.channel}-${now.getTime()}-${Math.floor(Math.random() * 1000)}`,
        readAt: now,
        metadata: { simulated: true, language: body.language },
      })
      .returning();

    await tx
      .update(conversations)
      .set({
        status: "open",
        lastInboundAt: now,
        lastMessageAt: now,
        lastMessagePreview: textBody.slice(0, 140),
        updatedAt: now,
      })
      .where(eq(conversations.id, conversationId));

    if (conv.leadId) {
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, conv.leadId));
    }

    await insertInboundNotificationTx(tx, {
      orgId,
      assignedUserId: conv.assignedToId,
      conversationId,
      senderName: contactRow?.fullName ?? "Customer",
      preview: textBody,
    });

    await recordConversationLeadEventTx(tx, {
      orgId,
      leadId: conv.leadId,
      actorId: null,
      eventType: "message_received",
      summary: `Simulated ${body.language.toUpperCase()} customer reply on ${conv.channel}`,
      metadata: {
        conversationId,
        messageId: inserted!.id,
        simulated: true,
      },
    });

    return {
      leadId: conv.leadId,
      message: mapMessageToResponse({
        msg: inserted!,
        senderName: null,
        templateName: null,
      }),
      serviceWindow: evaluateServiceWindow(now, now),
    };
  });

  if (result.leadId) {
    await safeTriggerAutomations({
      orgId,
      trigger: "message_received",
      leadId: result.leadId,
      messageBody: textBody,
    });
  }

  return {
    ok: true,
    deduplicated: false,
    message: result.message,
    serviceWindow: result.serviceWindow,
  };
}
