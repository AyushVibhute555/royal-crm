import { eq } from "drizzle-orm";
import type { Database } from "../client.js";
import {
  contactIdentities,
  conversationReads,
  conversations,
  messages,
  messageTemplates,
  savedReplies,
} from "../schema/index.js";
import { CONVERSATION_SCRIPTS } from "./data.js";
import type { SeededLeadsResult } from "./leads.js";
import { deterministicUuid, HOUR_MS, type SeedRng } from "./rng.js";
import type { SeededUsersResult } from "./users.js";

export async function seedInboxAndTemplates(
  db: Database,
  orgId: string,
  usersResult: SeededUsersResult,
  leadsResult: SeededLeadsResult,
  rng: SeedRng,
  seedAnchor: Date,
): Promise<{
  conversationsCount: number;
  messagesCount: number;
  templatesCount: number;
  savedRepliesCount: number;
}> {
  const templates: (typeof messageTemplates.$inferInsert)[] = [
    {
      id: deterministicUuid("tpl:welcome-en"),
      orgId,
      name: "Welcome Enquiry (EN)",
      category: "utility",
      language: "en",
      body: "Namaste {{1}}, thank you for enquiring about {{2}} by Royal Infra Realty. Reply here anytime to schedule a guided layout visit.",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: false,
      providerTemplateName: "hello_world",
    },
    {
      id: deterministicUuid("tpl:welcome-kn"),
      orgId,
      name: "Welcome Enquiry (KN) [needs native-speaker review]",
      category: "utility",
      language: "kn",
      body: "ನಮಸ್ಕಾರ {{1}}, ರಾಯಲ್ ಇನ್ಫ್ರಾ ರಿಯಾಲ್ಟಿಯ {{2}} ಯೋಜನೆಯ ಕುರಿತು ವಿಚಾರಿಸಿದ್ದಕ್ಕಾಗಿ ಧನ್ಯವಾದಗಳು. [needs native-speaker review]",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: true,
      providerTemplateName: "royal_welcome_kn_v1",
    },
    {
      id: deterministicUuid("tpl:brochure-share-en"),
      orgId,
      name: "Brochure & Layout Share (EN)",
      category: "utility",
      language: "en",
      body: "Hi {{1}}, sharing the official brochure, dimensions, and pricing sheet for {{2}}. Let us know if you prefer 30x40 or 40x60 plots. {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: false,
      providerTemplateName: "royal_brochure_en_v1",
    },
    {
      id: deterministicUuid("tpl:brochure-share-kn"),
      orgId,
      name: "Brochure & Layout Share (KN) [needs native-speaker review]",
      category: "utility",
      language: "kn",
      body: "ನಮಸ್ಕಾರ {{1}}, {{2}} ಯೋಜನೆಯ ಬ್ರೋಷರ್ ಮತ್ತು ಬೆಲೆ ಪಟ್ಟಿಯನ್ನು ಹಂಚಿಕೊಳ್ಳಲಾಗಿದೆ. [needs native-speaker review] {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: true,
      providerTemplateName: "royal_brochure_kn_v1",
    },
    {
      id: deterministicUuid("tpl:followup-1-en"),
      orgId,
      name: "Follow-up 1: Weekend Visit Offer (EN)",
      category: "marketing",
      language: "en",
      body: "Hi {{1}}, guided weekend site visits for {{2}} are open with complimentary cab pickup. Reply to reserve your preferred slot. {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: false,
      providerTemplateName: "royal_followup_1_en",
    },
    {
      id: deterministicUuid("tpl:followup-2-kn"),
      orgId,
      name: "Follow-up 2: Corner Plot Update (KN) [needs native-speaker review]",
      category: "marketing",
      language: "kn",
      body: "ನಮಸ್ಕಾರ {{1}}, {{2}} ಲೇಔಟ್‌ನಲ್ಲಿ ಸೀಮಿತ ಪೂರ್ವ ಮುಖದ ನಿವೇಶನಗಳು ಲಭ್ಯವಿವೆ. ಸೈಟ್ ಭೇಟಿಗೆ ಉತ್ತರಿಸಿ. [needs native-speaker review] {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: true,
      providerTemplateName: "royal_followup_2_kn",
    },
    {
      id: deterministicUuid("tpl:visit-reminder-en"),
      orgId,
      name: "Site Visit Reminder (EN)",
      category: "utility",
      language: "en",
      body: "Reminder for {{1}}: Your site visit to {{2}} is scheduled shortly. Our property advisor will share the live location pin 1 hour prior.",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: false,
      providerTemplateName: "royal_visit_reminder_en",
    },
    {
      id: deterministicUuid("tpl:noshow-enquiry-reply-en"),
      orgId,
      name: "No-Show Recovery & Enquiry Reply (EN)",
      category: "utility",
      language: "en",
      body: "Hi {{1}}, we missed connecting with you for the {{2}} enquiry/visit. Would Tuesday or Saturday morning work better for a quick call or tour?",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: false,
      providerTemplateName: "royal_noshow_reply_en",
    },
  ];

  await db.insert(messageTemplates).values(templates);

  const savedReplyRows: (typeof savedReplies.$inferInsert)[] = [
    {
      id: deterministicUuid("sr:1"),
      orgId,
      ownerUserId: null,
      title: "Pricing & Payment Milestones",
      body: "Plots follow a transparent schedule: 10% booking token, 40% within 30 days, and 50% at registration. Bank loan assistance up to 75% is available with SBI & HDFC.",
    },
    {
      id: deterministicUuid("sr:2"),
      orgId,
      ownerUserId: null,
      title: "Weekend Cab Pickup (Hebbal / Silk Board)",
      body: "We run complimentary cab pickups every Saturday & Sunday at 9:30 AM and 2:30 PM from Hebbal Flyover and Silk Board Junction. Please share your preferred pickup point.",
    },
    {
      id: deterministicUuid("sr:3"),
      orgId,
      ownerUserId: null,
      title: "RERA & Clear Title Assurance",
      body: "All Royal Infra plotted developments carry clear A-Khata / BIAAPA / MUDA approvals with RERA registration where applicable. We also provide legal opinion sets on request.",
    },
    {
      id: deterministicUuid("sr:4"),
      orgId,
      ownerUserId: null,
      title: "Royal Farms Drip Irrigation & Maintenance",
      body: "Royal Farms Gundlupet parcels (1 to 5 acres) include solar perimeter fencing, drip irrigation, borewell water access, and on-site caretaker management.",
    },
    {
      id: deterministicUuid("sr:5"),
      orgId,
      ownerUserId: null,
      title: "NRI Investor KYC & PoA Guide",
      body: "For NRI buyers we support video walkthroughs, NRE/NRO payment receipts, and consulate-attested Power of Attorney checklists so you can close cleanly from abroad.",
    },
    {
      id: deterministicUuid("sr:6"),
      orgId,
      ownerUserId: null,
      title: "Post-Visit Plot Hold (48 Hours)",
      body: "Would you like us to place a 48-hour courtesy hold on your shortlisted plot while your family reviews the cost sheet?",
    },
  ];

  await db.insert(savedReplies).values(savedReplyRows);

  const identityRows = await db
    .select({
      id: contactIdentities.id,
      contactId: contactIdentities.contactId,
    })
    .from(contactIdentities)
    .where(eq(contactIdentities.orgId, orgId));
  const identityByContactId = new Map<string, string>();
  for (const row of identityRows) {
    if (!identityByContactId.has(row.contactId)) {
      identityByContactId.set(row.contactId, row.id);
    }
  }

  const allStaffIds = Array.from(usersResult.usersByKey.entries())
    .filter(([key]) => key !== "marketing")
    .map(([, u]) => u.id);

  const convRows: (typeof conversations.$inferInsert)[] = [];
  const msgRows: (typeof messages.$inferInsert)[] = [];
  const readRows: (typeof conversationReads.$inferInsert)[] = [];
  const convCount = Math.min(40, leadsResult.leadsList.length);

  for (let i = 0; i < convCount; i += 1) {
    const lead = leadsResult.leadsList[i]!;
    const script = CONVERSATION_SCRIPTS[i % CONVERSATION_SCRIPTS.length]!;
    const channel: "whatsapp" | "instagram" | "messenger" =
      i % 6 === 0 ? "instagram" : i % 9 === 0 ? "messenger" : "whatsapp";

    const convId = deterministicUuid(`conversation:${i + 1}`);
    const identityId = identityByContactId.get(lead.contactId) ?? null;
    const isUnassigned = i >= 1 && i <= 5;
    const assignedToId = isUnassigned ? null : lead.ownerId;
    const status: "open" | "closed" = i >= 35 && i <= 38 ? "closed" : "open";
    const simPrefix =
      channel === "whatsapp" ? "sim-wa" : channel === "instagram" ? "sim-ig" : "sim-ms";

    // Index 39: first outbound template only, ZERO inbound messages (tests first-contact template rule)
    if (i === 39) {
      const sentAt = new Date(seedAnchor.getTime() - 4 * HOUR_MS);
      convRows.push({
        id: convId,
        orgId,
        leadId: lead.id,
        contactId: lead.contactId,
        contactIdentityId: identityId,
        assignedToId,
        channel,
        status: "open",
        lastInboundAt: null,
        lastMessageAt: sentAt,
        lastMessagePreview:
          "Namaste! Thank you for enquiring about Royal Infra Realty. Reply here anytime.",
        createdAt: sentAt,
        updatedAt: sentAt,
      });
      msgRows.push({
        id: deterministicUuid(`msg:${i + 1}:1`),
        orgId,
        conversationId: convId,
        senderUserId: assignedToId,
        templateId: templates[0]!.id,
        channel,
        direction: "outbound",
        kind: "template",
        status: "delivered",
        body: `Namaste ${lead.fullName}, thank you for enquiring about Royal Infra Realty. Reply here anytime to schedule a guided layout visit.`,
        renderedVariables: { templateName: templates[0]!.name, language: "en" },
        providerMessageId: `${simPrefix}-seed-${i + 1}-1`,
        sentAt,
        deliveredAt: new Date(sentAt.getTime() + 3_000),
        metadata: { simulated: true },
        createdAt: sentAt,
      });
      continue;
    }

    // Indexes 1..23 inside 24h window (2h..19h ago); indexes 0 and 24..38 outside 24h window (28h..72h ago)
    const isInsideWindow = i >= 1 && i <= 23;
    const lastInboundOffsetHours = isInsideWindow
      ? 2 + (i % 17)
      : 28 + ((i * 3) % 44);
    const lastInboundAt = new Date(
      seedAnchor.getTime() - lastInboundOffsetHours * HOUR_MS,
    );
    const baseTime = new Date(lastInboundAt.getTime() - 45 * 60_000);
    const endsOnInbound = i >= 1 && i <= 9;
    const outbound2Time = new Date(lastInboundAt.getTime() + 10 * 60_000);
    const finalMessageTime = endsOnInbound ? lastInboundAt : outbound2Time;
    const finalPreview = endsOnInbound ? script.inbound2 : script.outbound2;

    convRows.push({
      id: convId,
      orgId,
      leadId: lead.id,
      contactId: lead.contactId,
      contactIdentityId: identityId,
      assignedToId,
      channel,
      status,
      lastInboundAt,
      lastMessageAt: finalMessageTime,
      lastMessagePreview: finalPreview,
      createdAt: baseTime,
      updatedAt: finalMessageTime,
    });

    msgRows.push(
      {
        id: deterministicUuid(`msg:${i + 1}:1`),
        orgId,
        conversationId: convId,
        channel,
        direction: "inbound",
        kind: "text",
        status: "read",
        body: script.inbound1,
        providerMessageId: `${simPrefix}-seed-in-${i + 1}-1`,
        readAt: baseTime,
        createdAt: baseTime,
      },
      {
        id: deterministicUuid(`msg:${i + 1}:2`),
        orgId,
        conversationId: convId,
        senderUserId: lead.ownerId,
        channel,
        direction: "outbound",
        kind: "text",
        status: "read",
        body: script.outbound1,
        providerMessageId: `${simPrefix}-seed-out-${i + 1}-2`,
        sentAt: new Date(baseTime.getTime() + 15 * 60_000),
        deliveredAt: new Date(baseTime.getTime() + 15 * 60_000 + 2_000),
        readAt: new Date(baseTime.getTime() + 16 * 60_000),
        metadata: { simulated: true },
        createdAt: new Date(baseTime.getTime() + 15 * 60_000),
      },
      {
        id: deterministicUuid(`msg:${i + 1}:3`),
        orgId,
        conversationId: convId,
        channel,
        direction: "inbound",
        kind: "text",
        status: "read",
        body: script.inbound2,
        providerMessageId: `${simPrefix}-seed-in-${i + 1}-3`,
        readAt: lastInboundAt,
        createdAt: lastInboundAt,
      },
    );

    if (!endsOnInbound) {
      const msgStatus = i < 14 ? "delivered" : "read";
      msgRows.push({
        id: deterministicUuid(`msg:${i + 1}:4`),
        orgId,
        conversationId: convId,
        senderUserId: lead.ownerId,
        channel,
        direction: "outbound",
        kind: "text",
        status: msgStatus,
        body: script.outbound2,
        providerMessageId: `${simPrefix}-seed-out-${i + 1}-4`,
        sentAt: outbound2Time,
        deliveredAt: new Date(outbound2Time.getTime() + 3_000),
        readAt:
          msgStatus === "read"
            ? new Date(outbound2Time.getTime() + 8_000)
            : null,
        metadata: { simulated: true },
        createdAt: outbound2Time,
      });
    }

    if (i % 5 === 0) {
      msgRows.push({
        id: deterministicUuid(`msg:${i + 1}:note`),
        orgId,
        conversationId: convId,
        senderUserId: lead.ownerId,
        channel,
        direction: "internal_note",
        kind: "internal_note",
        status: "read",
        body: "Internal note: Buyer prefers corner / East-facing option; prepare cost sheet before next follow-up.",
        readAt: finalMessageTime,
        createdAt: new Date(finalMessageTime.getTime() + 60_000),
      });
    }

    // Leave conversations 1..8 unread for staff; mark 9..38 as read by staff users
    if (i > 8) {
      for (const staffId of allStaffIds) {
        readRows.push({
          id: deterministicUuid(`conv-read:${i + 1}:${staffId}`),
          orgId,
          userId: staffId,
          conversationId: convId,
          lastReadAt: new Date(finalMessageTime.getTime() + 5_000),
          createdAt: finalMessageTime,
          updatedAt: finalMessageTime,
        });
      }
    }
  }

  await db.insert(conversations).values(convRows);
  await db.insert(messages).values(msgRows);
  if (readRows.length > 0) {
    await db.insert(conversationReads).values(readRows);
  }

  return {
    conversationsCount: convRows.length,
    messagesCount: msgRows.length,
    templatesCount: templates.length,
    savedRepliesCount: savedReplyRows.length,
  };
}
