import type { Database } from "../client.js";
import {
  conversations,
  messages,
  messageTemplates,
} from "../schema/index.js";
import { CONVERSATION_SCRIPTS } from "./data.js";
import type { SeededLeadsResult } from "./leads.js";
import { deterministicUuid, HOUR_MS, type SeedRng } from "./rng.js";

export async function seedInboxAndTemplates(
  db: Database,
  orgId: string,
  leadsResult: SeededLeadsResult,
  rng: SeedRng,
  seedAnchor: Date,
): Promise<{ conversationsCount: number }> {
  const templates: (typeof messageTemplates.$inferInsert)[] = [
    {
      id: deterministicUuid("tpl:welcome-en"),
      orgId,
      name: "Instant Welcome (EN)",
      category: "utility",
      language: "en",
      body: "Namaste {{1}}, thank you for enquiring about {{2}} by Royal Infra Realty. Sharing the brochure & layout map here.",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: false,
      providerTemplateName: "hello_world",
    },
    {
      id: deterministicUuid("tpl:welcome-kn"),
      orgId,
      name: "Instant Welcome (KN) [needs native-speaker review]",
      category: "utility",
      language: "kn",
      body: "ನಮಸ್ಕಾರ {{1}}, ರಾಯಲ್ ಇನ್ಫ್ರಾ ರಿಯಾಲ್ಟಿಯ {{2}} ಯೋಜನೆಯ ಕುರಿತು ವಿಚಾರಿಸಿದ್ದಕ್ಕಾಗಿ ಧನ್ಯವಾದಗಳು. [needs native-speaker review]",
      variables: ["lead_name", "project_name"],
      isReraRequired: false,
      needsNativeReview: true,
      providerTemplateName: "royal_welcome_kn_v1",
    },
    {
      id: deterministicUuid("tpl:project-offer-en"),
      orgId,
      name: "Weekend Plot Visit Offer (EN)",
      category: "marketing",
      language: "en",
      body: "Hi {{1}}, guided site visits for {{2}} are open this weekend. Reserve your slot & view available corner plots. {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: false,
      providerTemplateName: "royal_visit_offer_en",
    },
    {
      id: deterministicUuid("tpl:project-offer-kn"),
      orgId,
      name: "Weekend Plot Visit Offer (KN) [needs native-speaker review]",
      category: "marketing",
      language: "kn",
      body: "ನಮಸ್ಕಾರ {{1}}, ಈ ವಾರಾಂತ್ಯದಲ್ಲಿ {{2}} ಸೈಟ್ ಭೇಟಿಗಾಗಿ ನಿಮ್ಮ ಸಮಯವನ್ನು ಕಾಯ್ದಿರಿಸಿ. [needs native-speaker review] {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: true,
      providerTemplateName: "royal_visit_offer_kn",
    },
  ];

  await db.insert(messageTemplates).values(templates);

  const convRows: (typeof conversations.$inferInsert)[] = [];
  const msgRows: (typeof messages.$inferInsert)[] = [];
  const convCount = Math.min(40, leadsResult.leadsList.length);

  for (let i = 0; i < convCount; i += 1) {
    const lead = leadsResult.leadsList[i]!;
    const script = CONVERSATION_SCRIPTS[i % CONVERSATION_SCRIPTS.length]!;
    const channel: "whatsapp" | "instagram" | "messenger" =
      i % 6 === 0 ? "instagram" : i % 9 === 0 ? "messenger" : "whatsapp";

    const baseTime = new Date(
      seedAnchor.getTime() - rng.int(1, 36) * HOUR_MS,
    );
    const convId = deterministicUuid(`conversation:${i + 1}`);

    convRows.push({
      id: convId,
      orgId,
      leadId: lead.id,
      contactId: lead.contactId,
      assignedToId: lead.ownerId,
      channel,
      lastInboundAt: new Date(baseTime.getTime() + 45 * 60_000),
      lastMessageAt: new Date(baseTime.getTime() + 60 * 60_000),
      lastMessagePreview: script.outbound2,
      unreadCount: i < 8 ? 1 : 0,
      isClosed: false,
      createdAt: baseTime,
      updatedAt: new Date(baseTime.getTime() + 60 * 60_000),
    });

    msgRows.push(
      {
        id: deterministicUuid(`msg:${i + 1}:1`),
        orgId,
        conversationId: convId,
        channel,
        direction: "inbound",
        status: "read",
        body: script.inbound1,
        createdAt: baseTime,
      },
      {
        id: deterministicUuid(`msg:${i + 1}:2`),
        orgId,
        conversationId: convId,
        senderUserId: lead.ownerId,
        channel,
        direction: "outbound",
        status: "read",
        body: script.outbound1,
        createdAt: new Date(baseTime.getTime() + 15 * 60_000),
      },
      {
        id: deterministicUuid(`msg:${i + 1}:3`),
        orgId,
        conversationId: convId,
        channel,
        direction: "inbound",
        status: "read",
        body: script.inbound2,
        createdAt: new Date(baseTime.getTime() + 45 * 60_000),
      },
      {
        id: deterministicUuid(`msg:${i + 1}:4`),
        orgId,
        conversationId: convId,
        senderUserId: lead.ownerId,
        channel,
        direction: "outbound",
        status: i < 5 ? "delivered" : "read",
        body: script.outbound2,
        createdAt: new Date(baseTime.getTime() + 60 * 60_000),
      },
    );
  }

  await db.insert(conversations).values(convRows);
  await db.insert(messages).values(msgRows);

  return { conversationsCount: convRows.length };
}
