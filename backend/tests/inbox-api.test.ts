import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, count, desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv, resetEnvCache } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  auditLogs,
  consentRecords,
  contacts,
  conversations,
  leads,
  messages,
  notifications,
  organizations,
  projects,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import { deterministicUuid } from "../src/db/seed/rng.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return arr
    .map((entry) => entry.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signInAsRole(
  app: FastifyInstance,
  role: "owner_admin" | "manager" | "agent" | "marketing",
) {
  const res = await app.inject({
    method: "POST",
    url: "/api/demo/role-switch",
    payload: { role },
  });
  expect(res.statusCode).toBe(200);
  return extractCookie(res.headers["set-cookie"]);
}

describe("M5a Integration: Inbox Rules, Idempotency, Per-User Unreads, Cursor Pagination & RBAC", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await resetAndReseedDemoData({
      confirmDatabase: extractDatabaseName(getEnv().DATABASE_URL),
    });
    await closePool();
  });

  it("refuses free text outside 24h window and on first contact without inbound, while allowing templates with RERA footer", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);

    // Ensure conversation:25 (outside 24h window) & conversation:40 (no inbound) exist
    const outsideConvId = deterministicUuid("conversation:25");
    const zeroInboundConvId = deterministicUuid("conversation:40");

    // Ensure contact for outsideConvId has granted enquiry consent and registered project
    const [outsideConv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, outsideConvId))
      .limit(1);
    expect(outsideConv).toBeTruthy();

    await db.insert(consentRecords).values({
      orgId: org!.id,
      contactId: outsideConv!.contactId,
      leadId: outsideConv!.leadId,
      source: "landing_page",
      channel: "web_form",
      purpose: "enquiry_contact",
      status: "granted",
      noticeVersion: "v1",
      noticeText: "test",
    });

    const [regProj] = await db
      .select()
      .from(projects)
      .where(eq(projects.reraStatus, "registered"))
      .limit(1);
    if (outsideConv?.leadId && regProj) {
      await db
        .update(leads)
        .set({ projectId: regProj.id })
        .where(eq(leads.id, outsideConv.leadId));
    }

    // 1. Outside 24h window -> free text refused (400 SERVICE_WINDOW_EXPIRED)
    const expiredTextRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${outsideConvId}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: { body: "Should be blocked outside 24h", clientMessageId: "exp-txt-1" },
    });
    expect(expiredTextRes.statusCode).toBe(400);
    expect(expiredTextRes.json().error.code).toBe("SERVICE_WINDOW_EXPIRED");

    // 2. Utility template on outside-window registered project succeeds & auto-appends RERA footer
    const brochureTplId = deterministicUuid("tpl:brochure-share-en");
    const tplRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${outsideConvId}/messages/template`,
      headers: { cookie: ownerCookie },
      payload: {
        templateId: brochureTplId,
        variables: { lead_name: "Priya", project_name: regProj!.name },
        clientMessageId: "exp-tpl-1",
      },
    });
    expect(tplRes.statusCode).toBe(200);
    expect(tplRes.json().message.kind).toBe("template");
    expect(tplRes.json().message.body).toContain(regProj!.reraNumber);

    // 3. First contact without any inbound -> free text refused (FIRST_CONTACT_REQUIRES_TEMPLATE)
    const zeroTextRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${zeroInboundConvId}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: { body: "Hello before inbound", clientMessageId: "zero-txt-1" },
    });
    expect(zeroTextRes.statusCode).toBe(400);
    expect(zeroTextRes.json().error.code).toBe("FIRST_CONTACT_REQUIRES_TEMPLATE");
  });

  it("refuses marketing template on legacy_unverified consent and keeps internal notes off the channel adapter", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);

    // Create a fresh legacy_unverified contact + lead + open conversation
    const [legacyContact] = await db
      .insert(contacts)
      .values({
        orgId: org!.id,
        fullName: "Legacy Unverified Buyer",
        primaryPhoneE164: "+919000881122",
        isDemoSeed: true,
      })
      .returning();
    const [legacyLead] = await db
      .insert(leads)
      .values({
        orgId: org!.id,
        contactId: legacyContact!.id,
        fullName: "Legacy Unverified Buyer",
        stage: "new",
        source: "import",
        isDemoSeed: true,
      })
      .returning();
    await db.insert(consentRecords).values({
      orgId: org!.id,
      contactId: legacyContact!.id,
      leadId: legacyLead!.id,
      source: "import",
      channel: "csv_import",
      purpose: "marketing_updates",
      status: "legacy_unverified",
      noticeVersion: "csv-import",
      noticeText: "legacy",
    });

    const [legacyConv] = await db
      .insert(conversations)
      .values({
        orgId: org!.id,
        leadId: legacyLead!.id,
        contactId: legacyContact!.id,
        channel: "whatsapp",
        status: "open",
        lastInboundAt: new Date(),
      })
      .returning();

    const marketingTplId = deterministicUuid("tpl:followup-1-en");
    const mktRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${legacyConv!.id}/messages/template`,
      headers: { cookie: ownerCookie },
      payload: {
        templateId: marketingTplId,
        variables: { lead_name: "Legacy Buyer", project_name: "Royal Greens" },
        clientMessageId: "leg-mkt-1",
      },
    });
    expect(mktRes.statusCode).toBe(403);
    expect(mktRes.json().error.code).toBe("CONSENT_LEGACY_UNVERIFIED");

    // Internal note succeeds and never gets provider_message_id from channel adapter
    const noteBody = "Staff only: confirm Aadhaar KYC before booking";
    const noteRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${legacyConv!.id}/notes`,
      headers: { cookie: ownerCookie },
      payload: { body: noteBody },
    });
    expect(noteRes.statusCode).toBe(201);
    expect(noteRes.json().message.direction).toBe("internal_note");
    expect(noteRes.json().message.kind).toBe("internal_note");
    expect(noteRes.json().message.providerMessageId).toBeNull();
  });

  it("guarantees clientMessageId idempotency under 10 parallel sends and logs metadata-only audit entry", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const convId = deterministicUuid("conversation:2"); // inside 24h window
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);

    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    await db.insert(consentRecords).values({
      orgId: org!.id,
      contactId: conv!.contactId,
      leadId: conv!.leadId,
      source: "whatsapp",
      channel: "whatsapp",
      purpose: "enquiry_contact",
      status: "granted",
      noticeVersion: "v1",
      noticeText: "test",
    });

    const uniqueBody = "Secret parallel message body 991188";
    const clientMessageId = `parallel-id-${Date.now()}`;

    const responses = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        app.inject({
          method: "POST",
          url: `/api/inbox/conversations/${convId}/messages/text`,
          headers: { cookie: ownerCookie },
          payload: { body: uniqueBody, clientMessageId },
        }),
      ),
    );

    for (const r of responses) {
      expect(r.statusCode).toBe(200);
    }
    const freshCount = responses.filter((r) => !r.json().deduplicated).length;
    const dedupCount = responses.filter((r) => r.json().deduplicated).length;
    expect(freshCount).toBe(1);
    expect(dedupCount).toBe(9);

    const [msgCountRow] = await db
      .select({ cnt: count() })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, convId),
          eq(messages.clientMessageId, clientMessageId),
        ),
      );
    expect(Number(msgCountRow?.cnt ?? 0)).toBe(1);

    // Audit log records message_sent metadata only — never message body text
    const [auditRow] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "message_sent"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(auditRow).toBeTruthy();
    expect(JSON.stringify(auditRow)).not.toContain(uniqueBody);
  });

  it("enforces Agent 404 on foreign conversation & masking, Marketing 403 matrix, cursor pagination & per-user unreads", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const managerCookie = await signInAsRole(app, "manager");
    const agentCookie = await signInAsRole(app, "agent");
    const marketingCookie = await signInAsRole(app, "marketing");

    // 1. Agent list -> only own leads' conversations, masked contact details
    const agentList = await app.inject({
      method: "GET",
      url: "/api/inbox/conversations?limit=10",
      headers: { cookie: agentCookie },
    });
    expect(agentList.statusCode).toBe(200);
    const agentItems = agentList.json().items as Array<{
      id: string;
      contact: { phone: string | null; isMasked: boolean };
    }>;
    expect(agentItems.length).toBeGreaterThan(0);
    expect(agentItems[0]!.contact.isMasked).toBe(true);
    if (agentItems[0]!.contact.phone) {
      expect(agentItems[0]!.contact.phone).toContain("•••••");
    }

    // Find a conversation owned by a different user via Owner list
    const ownerList = await app.inject({
      method: "GET",
      url: "/api/inbox/conversations?limit=40",
      headers: { cookie: ownerCookie },
    });
    const ownIds = new Set(agentItems.map((i) => i.id));
    const foreignConv = (
      ownerList.json().items as Array<{ id: string }>
    ).find((c) => !ownIds.has(c.id));
    expect(foreignConv).toBeTruthy();

    // Agent requesting another agent's conversation gets 404
    const foreignDetail = await app.inject({
      method: "GET",
      url: `/api/inbox/conversations/${foreignConv!.id}`,
      headers: { cookie: agentCookie },
    });
    expect(foreignDetail.statusCode).toBe(404);

    // Agent cannot assign even their own conversation (403)
    const agentAssign = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${agentItems[0]!.id}/assign`,
      headers: { cookie: agentCookie },
      payload: { assignedUserId: null },
    });
    expect(agentAssign.statusCode).toBe(403);

    // 2. Marketing gets 403 on every Inbox endpoint
    for (const [method, url, payload] of [
      ["GET", "/api/inbox/unread-count", undefined],
      ["GET", "/api/inbox/conversations", undefined],
      ["GET", `/api/inbox/conversations/${foreignConv!.id}`, undefined],
      [
        "POST",
        `/api/inbox/conversations/${foreignConv!.id}/messages/text`,
        { body: "blocked" },
      ],
      ["GET", "/api/inbox/templates", undefined],
      ["GET", "/api/inbox/saved-replies", undefined],
    ] as const) {
      const mRes = await app.inject({
        method,
        url,
        headers: { cookie: marketingCookie },
        payload,
      });
      expect(mRes.statusCode).toBe(403);
    }

    // 3. Cursor pagination yields distinct non-overlapping pages
    const page1 = await app.inject({
      method: "GET",
      url: "/api/inbox/conversations?limit=10",
      headers: { cookie: ownerCookie },
    });
    expect(page1.statusCode).toBe(200);
    expect(page1.json().hasMore).toBe(true);
    const page2 = await app.inject({
      method: "GET",
      url: `/api/inbox/conversations?limit=10&cursor=${encodeURIComponent(page1.json().nextCursor)}`,
      headers: { cookie: ownerCookie },
    });
    expect(page2.statusCode).toBe(200);
    const ids1 = new Set(page1.json().items.map((x: { id: string }) => x.id));
    for (const row of page2.json().items as Array<{ id: string }>) {
      expect(ids1.has(row.id)).toBe(false);
    }

    // 4. Per-user unread isolation (Owner marking read does NOT mark read for Manager)
    const unreadConvId = deterministicUuid("conversation:3");
    const mgrBefore = await app.inject({
      method: "GET",
      url: "/api/inbox/unread-count",
      headers: { cookie: managerCookie },
    });
    const ownerBefore = await app.inject({
      method: "GET",
      url: "/api/inbox/unread-count",
      headers: { cookie: ownerCookie },
    });

    await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${unreadConvId}/read`,
      headers: { cookie: ownerCookie },
    });

    const ownerAfter = await app.inject({
      method: "GET",
      url: "/api/inbox/unread-count",
      headers: { cookie: ownerCookie },
    });
    const mgrAfter = await app.inject({
      method: "GET",
      url: "/api/inbox/unread-count",
      headers: { cookie: managerCookie },
    });
    expect(ownerAfter.json().unreadConversations).toBeLessThan(
      ownerBefore.json().unreadConversations,
    );
    expect(mgrAfter.json().unreadConversations).toBe(
      mgrBefore.json().unreadConversations,
    );
  });

  it("simulated inbound creates notification, opens 24h window, lazily progresses statuses, and returns 404 when DEMO_MODE=false", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const convId = deterministicUuid("conversation:26"); // expired 24h window

    const [nbRow] = await db
      .select({ total: count() })
      .from(notifications);
    const notifBefore = nbRow?.total ?? 0;

    const simRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${convId}/simulate-reply`,
      headers: { cookie: ownerCookie },
      payload: { language: "kn" },
    });
    expect(simRes.statusCode).toBe(200);
    expect(simRes.json().serviceWindow.isOpen).toBe(true);

    const [naRow] = await db
      .select({ total: count() })
      .from(notifications);
    const notifAfter = naRow?.total ?? 0;
    expect(Number(notifAfter)).toBeGreaterThan(Number(notifBefore));

    // Lazy simulated status progression (`sent` past 6s -> `delivered`/`read` on detail GET)
    const oldSent = new Date(Date.now() - 10_000);
    const msgInsertRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${convId}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: { body: "Check lazy progression", clientMessageId: `lazy-${Date.now()}` },
    });
    const createdMsgId = msgInsertRes.json().message.id as string;
    await db
      .update(messages)
      .set({ sentAt: oldSent, deliveredAt: oldSent, createdAt: oldSent })
      .where(eq(messages.id, createdMsgId));

    const detailAfter = await app.inject({
      method: "GET",
      url: `/api/inbox/conversations/${convId}`,
      headers: { cookie: ownerCookie },
    });
    const progressed = (
      detailAfter.json().messages as Array<{ id: string; status: string }>
    ).find((m) => m.id === createdMsgId);
    expect(progressed?.status).toBe("read");

    // Simulate reply returns 404 when DEMO_MODE is off
    try {
      vi.stubEnv("DEMO_MODE", "false");
      resetEnvCache();
      const disabledRes = await app.inject({
        method: "POST",
        url: `/api/inbox/conversations/${convId}/simulate-reply`,
        headers: { cookie: ownerCookie },
        payload: { language: "en" },
      });
      expect(disabledRes.statusCode).toBe(404);
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });
});
