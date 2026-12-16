import { and, desc, eq, or } from "drizzle-orm";
import { safeTriggerAutomations } from "../../automation/index.js";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  leadEvents,
  leads,
  messages,
} from "../../db/schema/index.js";
import {
  insertInboundNotificationTx,
  recordConversationLeadEventTx,
} from "../../modules/inbox/repository.js";
import {
  parseWhatsappWebhookPayload,
  type ParsedWhatsappInboundMessage,
  type ParsedWhatsappStatusUpdate,
} from "./webhook-parser.js";

const STATUS_RANK: Record<string, number> = {
  queued: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

function normalizeWaPhoneE164(waId: string | null): string | null {
  if (!waId) return null;
  const digits = waId.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

async function processSingleInboundMessage(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  orgId: string,
  msg: ParsedWhatsappInboundMessage,
): Promise<{ leadId: string; isNewLead: boolean; body: string } | null> {
  const [existingMsg] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.channel, "whatsapp"),
        eq(messages.providerMessageId, msg.wamid),
      ),
    )
    .limit(1);

  if (existingMsg) {
    return null;
  }

  const normalizedPhone = normalizeWaPhoneE164(msg.waId);

  const identityFilters = [];
  if (msg.bsuid) identityFilters.push(eq(contactIdentities.bsuid, msg.bsuid));
  if (msg.waId) identityFilters.push(eq(contactIdentities.waId, msg.waId));
  if (normalizedPhone) identityFilters.push(eq(contactIdentities.phoneE164, normalizedPhone));

  let [matchedIdentity] =
    identityFilters.length > 0
      ? await tx
          .select()
          .from(contactIdentities)
          .where(and(eq(contactIdentities.orgId, orgId), or(...identityFilters)!))
          .limit(1)
      : [];

  let contactRow = matchedIdentity
    ? (
        await tx
          .select()
          .from(contacts)
          .where(eq(contacts.id, matchedIdentity.contactId))
          .limit(1)
      )[0]
    : undefined;

  if (!contactRow && normalizedPhone) {
    [contactRow] = await tx
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.orgId, orgId),
          eq(contacts.primaryPhoneE164, normalizedPhone),
        ),
      )
      .limit(1);
  }

  const now = new Date();
  if (!contactRow) {
    const [createdContact] = await tx
      .insert(contacts)
      .values({
        orgId,
        fullName: msg.displayName,
        primaryPhoneE164: normalizedPhone,
        isDemoSeed: false,
      })
      .returning();
    contactRow = createdContact!;

    const [createdIdentity] = await tx
      .insert(contactIdentities)
      .values({
        orgId,
        contactId: contactRow.id,
        phoneE164: normalizedPhone,
        waId: msg.waId,
        bsuid: msg.bsuid,
      })
      .returning();
    matchedIdentity = createdIdentity!;

    await tx.insert(consentRecords).values({
      orgId,
      contactId: contactRow.id,
      source: "whatsapp_cloud",
      channel: "whatsapp",
      purpose: "enquiry_contact",
      status: "granted",
      noticeVersion: "whatsapp-inbound-v1",
      noticeText: "Customer initiated WhatsApp conversation",
      pageSlug: msg.referral?.sourceId ?? null,
      consentedAt: msg.sentAt,
    });
  } else {
    if (normalizedPhone && !contactRow.primaryPhoneE164) {
      const [updated] = await tx
        .update(contacts)
        .set({ primaryPhoneE164: normalizedPhone, updatedAt: now })
        .where(eq(contacts.id, contactRow.id))
        .returning();
      if (updated) contactRow = updated;
    }

    if (!matchedIdentity) {
      const [createdIdentity] = await tx
        .insert(contactIdentities)
        .values({
          orgId,
          contactId: contactRow.id,
          phoneE164: normalizedPhone,
          waId: msg.waId,
          bsuid: msg.bsuid,
        })
        .returning();
      matchedIdentity = createdIdentity!;
    } else if (
      (msg.bsuid && !matchedIdentity.bsuid) ||
      (msg.waId && !matchedIdentity.waId) ||
      (normalizedPhone && !matchedIdentity.phoneE164)
    ) {
      const [updatedId] = await tx
        .update(contactIdentities)
        .set({
          bsuid: matchedIdentity.bsuid ?? msg.bsuid,
          waId: matchedIdentity.waId ?? msg.waId,
          phoneE164: matchedIdentity.phoneE164 ?? normalizedPhone,
        })
        .where(eq(contactIdentities.id, matchedIdentity.id))
        .returning();
      if (updatedId) matchedIdentity = updatedId;
    }
  }

  let [leadRow] = await tx
    .select()
    .from(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.contactId, contactRow.id)))
    .orderBy(desc(leads.createdAt))
    .limit(1);

  let isNewLead = false;
  if (!leadRow) {
    isNewLead = true;
    let matchedCampaignId: string | null = null;
    if (msg.referral?.sourceId) {
      const [camp] = await tx
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(
          and(
            eq(campaigns.orgId, orgId),
            eq(campaigns.externalCampaignId, msg.referral.sourceId),
          ),
        )
        .limit(1);
      matchedCampaignId = camp?.id ?? null;
    }

    const [createdLead] = await tx
      .insert(leads)
      .values({
        orgId,
        contactId: contactRow.id,
        fullName: contactRow.fullName,
        source: "whatsapp",
        stage: "new",
        campaignId: matchedCampaignId,
        utmSource: msg.referral ? "meta_ctwa" : "whatsapp",
        utmMedium: msg.referral ? "paid_social" : "organic",
        utmCampaign: msg.referral?.sourceId ?? null,
        fbclid: msg.referral?.ctwaClid ?? null,
        referrer: msg.referral?.sourceUrl ?? null,
        lastActivityAt: msg.sentAt,
        isDemoSeed: contactRow.isDemoSeed,
      })
      .returning();
    leadRow = createdLead!;

    await tx.insert(leadEvents).values({
      orgId,
      leadId: leadRow.id,
      eventType: "lead_created",
      summary: msg.bsuid && !normalizedPhone
        ? "Inbound WhatsApp lead created (phoneless BSUID)"
        : "Inbound WhatsApp lead created",
      metadata: {
        channel: "whatsapp",
        wamid: msg.wamid,
        bsuid: msg.bsuid,
        referral: msg.referral,
      },
    });
  } else {
    // Re-enquiry/reply never alters lead stage; only updates activity timestamp
    await tx
      .update(leads)
      .set({ lastActivityAt: msg.sentAt, updatedAt: now })
      .where(eq(leads.id, leadRow.id));
  }

  let [conv] = await tx
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.orgId, orgId),
        eq(conversations.contactId, contactRow.id),
        eq(conversations.channel, "whatsapp"),
      ),
    )
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);

  if (!conv) {
    const [createdConv] = await tx
      .insert(conversations)
      .values({
        orgId,
        leadId: leadRow.id,
        contactId: contactRow.id,
        contactIdentityId: matchedIdentity?.id ?? null,
        assignedToId: leadRow.ownerId,
        channel: "whatsapp",
        status: "open",
        lastInboundAt: msg.sentAt,
        lastMessageAt: msg.sentAt,
        lastMessagePreview: msg.body.slice(0, 140),
      })
      .returning();
    conv = createdConv!;
  } else {
    const [updatedConv] = await tx
      .update(conversations)
      .set({
        status: "open",
        leadId: conv.leadId ?? leadRow.id,
        contactIdentityId: conv.contactIdentityId ?? matchedIdentity?.id ?? null,
        lastInboundAt: msg.sentAt,
        lastMessageAt: msg.sentAt,
        lastMessagePreview: msg.body.slice(0, 140),
        updatedAt: now,
      })
      .where(eq(conversations.id, conv.id))
      .returning();
    if (updatedConv) conv = updatedConv;
  }

  const [insertedMsg] = await tx
    .insert(messages)
    .values({
      orgId,
      conversationId: conv.id,
      channel: "whatsapp",
      direction: "inbound",
      kind: "text",
      status: "delivered",
      body: msg.body,
      providerMessageId: msg.wamid,
      deliveredAt: msg.sentAt,
      createdAt: msg.sentAt,
      metadata: {
        source: "whatsapp_cloud_webhook",
        bsuid: msg.bsuid,
        waId: msg.waId,
        username: msg.username,
        referral: msg.referral,
      },
    })
    .onConflictDoNothing()
    .returning();

  if (insertedMsg) {
    await insertInboundNotificationTx(tx, {
      orgId,
      assignedUserId: conv.assignedToId,
      conversationId: conv.id,
      senderName: contactRow.fullName,
      preview: msg.body,
    });

    await recordConversationLeadEventTx(tx, {
      orgId,
      leadId: leadRow.id,
      actorId: null,
      eventType: "message_received",
      summary: msg.bsuid && !normalizedPhone
        ? "Received WhatsApp message (BSUID)"
        : "Received WhatsApp message",
      metadata: {
        conversationId: conv.id,
        messageId: insertedMsg.id,
        wamid: msg.wamid,
        bsuid: msg.bsuid,
      },
    });
  }

  return { leadId: leadRow.id, isNewLead, body: msg.body };
}

async function processSingleStatusUpdate(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  orgId: string,
  st: ParsedWhatsappStatusUpdate,
): Promise<void> {
  const [msgRow] = await tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.channel, "whatsapp"),
        eq(messages.providerMessageId, st.wamid),
      ),
    )
    .for("update")
    .limit(1);

  if (!msgRow) {
    return;
  }

  const currentRank = STATUS_RANK[msgRow.status] ?? 0;
  const nextRank = STATUS_RANK[st.status] ?? 0;
  const allowFailedTransition = st.status === "failed" && currentRank < 3;

  if (nextRank <= currentRank && !allowFailedTransition) {
    return;
  }

  await tx
    .update(messages)
    .set({
      status: st.status,
      sentAt:
        st.status === "sent" ? (msgRow.sentAt ?? st.timestamp) : msgRow.sentAt,
      deliveredAt:
        st.status === "delivered"
          ? (msgRow.deliveredAt ?? st.timestamp)
          : msgRow.deliveredAt,
      readAt:
        st.status === "read" ? (msgRow.readAt ?? st.timestamp) : msgRow.readAt,
      errorCode: st.status === "failed" ? st.errorCode : msgRow.errorCode,
      errorMessage:
        st.status === "failed" ? st.errorMessage : msgRow.errorMessage,
    })
    .where(eq(messages.id, msgRow.id));

  if (st.recipientBsuid) {
    const [convRow] = await tx
      .select({ contactIdentityId: conversations.contactIdentityId })
      .from(conversations)
      .where(eq(conversations.id, msgRow.conversationId))
      .limit(1);

    if (convRow?.contactIdentityId) {
      await tx
        .update(contactIdentities)
        .set({ bsuid: st.recipientBsuid })
        .where(
          and(
            eq(contactIdentities.id, convRow.contactIdentityId),
            eq(contactIdentities.orgId, orgId),
          ),
        );
    }
  }
}

export async function processWhatsappCloudWebhook(
  orgId: string,
  payload: unknown,
): Promise<{
  inboundCount: number;
  statusCount: number;
}> {
  const batch = parseWhatsappWebhookPayload(payload);
  const db = getDb();

  const postInboundTriggers: Array<{
    leadId: string;
    isNewLead: boolean;
    body: string;
  }> = [];

  await db.transaction(async (tx) => {
    for (const inbound of batch.inboundMessages) {
      const res = await processSingleInboundMessage(tx, orgId, inbound);
      if (res) postInboundTriggers.push(res);
    }
    for (const statusUpd of batch.statusUpdates) {
      await processSingleStatusUpdate(tx, orgId, statusUpd);
    }
  });

  for (const trig of postInboundTriggers) {
    if (trig.isNewLead) {
      await safeTriggerAutomations({
        orgId,
        trigger: "lead_created",
        leadId: trig.leadId,
      });
    }
    await safeTriggerAutomations({
      orgId,
      trigger: "message_received",
      leadId: trig.leadId,
      messageBody: trig.body,
    });
  }

  return {
    inboundCount: batch.inboundMessages.length,
    statusCount: batch.statusUpdates.length,
  };
}
