import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { buildApp } from "../src/app.js";
import { closePool, getDb } from "../src/db/client.js";
import { auditLogs, contacts, leads } from "../src/db/schema/index.js";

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
  const cookie = extractCookie(res.headers["set-cookie"]);
  expect(cookie).toContain("better-auth");
  const sessionRes = await app.inject({
    method: "GET",
    url: "/api/session",
    headers: { cookie },
  });
  expect(sessionRes.statusCode).toBe(200);
  return {
    cookie,
    user: sessionRes.json().user as {
      id: string;
      orgId: string;
      role: string;
      email: string;
    },
  };
}

describe("M2a Leads Core API Integration", () => {
  let app: FastifyInstance;
  const createdLeadIds: string[] = [];
  const createdContactIds: string[] = [];

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    const db = getDb();
    if (createdLeadIds.length > 0) {
      await db.delete(leads).where(inArray(leads.id, createdLeadIds));
    }
    if (createdContactIds.length > 0) {
      await db.delete(contacts).where(inArray(contacts.id, createdContactIds));
    }
    await app.close();
    await closePool();
  });

  it("enforces role permissions and masking across Owner, Manager, Agent, and Marketing", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");

    // Marketing is blocked from all lead endpoints
    const mktList = await app.inject({
      method: "GET",
      url: "/api/leads",
      headers: { cookie: marketing.cookie },
    });
    expect(mktList.statusCode).toBe(403);

    const mktOpts = await app.inject({
      method: "GET",
      url: "/api/leads/options",
      headers: { cookie: marketing.cookie },
    });
    expect(mktOpts.statusCode).toBe(403);

    // Owner and Manager see full list with raw contacts
    const ownerList = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=10",
      headers: { cookie: owner.cookie },
    });
    expect(ownerList.statusCode).toBe(200);
    const ownerData = ownerList.json();
    expect(ownerData.scope).toBe("all");
    expect(ownerData.total).toBeGreaterThanOrEqual(480);
    expect(ownerData.items[0].contact.canReveal).toBe(false);
    expect(ownerData.items[0].contact.phone).toMatch(/^\+/);

    const mgrList = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=10",
      headers: { cookie: manager.cookie },
    });
    expect(mgrList.statusCode).toBe(200);
    expect(mgrList.json().scope).toBe("all");
    expect(mgrList.json().items[0].contact.canReveal).toBe(false);
    expect(mgrList.json().items[0].contact.phone).toMatch(/^\+/);

    // Agent sees only own leads with masked contact fields
    const agentList = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=20",
      headers: { cookie: agent.cookie },
    });
    expect(agentList.statusCode).toBe(200);
    const agentData = agentList.json();
    expect(agentData.scope).toBe("owner_only");
    expect(agentData.total).toBeGreaterThan(0);
    expect(agentData.total).toBeLessThan(ownerData.total);
    for (const item of agentData.items) {
      expect(item.ownerId).toBe(agent.user.id);
      expect(item.contact.canReveal).toBe(true);
      expect(item.contact.phone).toBeNull();
      expect(item.contact.email).toBeNull();
      expect(item.contact.maskedPhone).toContain("•••••");
    }

    // Agent cannot access a lead owned by someone else
    const foreignLead = ownerData.items.find(
      (i: { ownerId: string | null }) => i.ownerId && i.ownerId !== agent.user.id,
    );
    expect(foreignLead).toBeTruthy();
    const forbiddenDetail = await app.inject({
      method: "GET",
      url: `/api/leads/${foreignLead.id}`,
      headers: { cookie: agent.cookie },
    });
    expect(forbiddenDetail.statusCode).toBe(403);
  });

  it("supports create, re-enquiry dedupe, Lost reason validation, reveal + audit, tasks/notes, and merge", async () => {
    const agent = await signInAsRole(app, "agent");
    const db = getDb();

    const suffix = randomUUID().slice(0, 8);
    const createPrimary = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Nandini Kulkarni ${suffix}`,
        phone: "9845099881",
        email: `nandini.${suffix}@example.invalid`,
        locality: "Devanahalli",
        source: "referral",
        preferredLanguage: "kn",
        buyerType: "end_user",
        budgetMinInr: 4500000,
        budgetMaxInr: 6500000,
        tags: ["corner-plot"],
        note: "Initial plot requirement",
      },
    });
    expect(createPrimary.statusCode).toBe(201);
    const primaryBody = createPrimary.json();
    expect(primaryBody.deduplicated).toBe(false);
    const primaryId = primaryBody.item.id as string;
    createdLeadIds.push(primaryId);
    createdContactIds.push(primaryBody.item.contact.id as string);

    // Re-enquiry on same phone deduplicates and logs re_enquired
    const reEnquiry = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Nandini Kulkarni ${suffix}`,
        phone: "+91 98450 99881",
        source: "google",
        preferredLanguage: "en",
        buyerType: "end_user",
        note: "Second inquiry on Google form",
      },
    });
    expect(reEnquiry.json()).toMatchObject({ deduplicated: true });
    expect(reEnquiry.statusCode).toBe(200);
    expect(reEnquiry.json().item.id).toBe(primaryId);

    // Stage change to Lost without reason fails with 400
    const badLost = await app.inject({
      method: "PATCH",
      url: `/api/leads/${primaryId}`,
      headers: { cookie: agent.cookie },
      payload: { stage: "lost" },
    });
    expect(badLost.statusCode).toBe(400);

    // Stage change to Lost with reason succeeds
    const validLost = await app.inject({
      method: "PATCH",
      url: `/api/leads/${primaryId}`,
      headers: { cookie: agent.cookie },
      payload: { stage: "lost", lostReason: "budget_mismatch" },
    });
    expect(validLost.statusCode).toBe(200);
    expect(validLost.json().lead.stage).toBe("lost");
    expect(validLost.json().lead.lostReason).toBe("budget_mismatch");

    // Reveal contact returns unmasked phone and writes audit log
    const revealRes = await app.inject({
      method: "POST",
      url: `/api/leads/${primaryId}/reveal`,
      headers: { cookie: agent.cookie },
      payload: { reason: "M2a automated verification call" },
    });
    expect(revealRes.statusCode).toBe(200);
    expect(revealRes.json().phone).toBe("+919845099881");

    const [revealAudit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.actorUserId, agent.user.id),
          eq(auditLogs.action, "reveal"),
          eq(auditLogs.targetId, primaryId),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(revealAudit).toBeTruthy();
    expect(revealAudit?.reason).toBe("M2a automated verification call");

    // Add a note on second fuzzy duplicate lead, then merge into primary
    const createDup = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Nandini Kulkarni ${suffix}`,
        phone: "9845077665",
        locality: "Devanahalli",
        source: "meta",
        preferredLanguage: "en",
        buyerType: "investor",
      },
    });
    expect(createDup.statusCode).toBe(201);
    const dupId = createDup.json().item.id as string;
    const dupContactId = createDup.json().item.contact.id as string;
    createdLeadIds.push(dupId);
    createdContactIds.push(dupContactId);

    const dupCandidates = await app.inject({
      method: "GET",
      url: `/api/leads/${primaryId}/duplicates`,
      headers: { cookie: agent.cookie },
    });
    expect(dupCandidates.statusCode).toBe(200);
    expect(
      dupCandidates
        .json()
        .items.some((c: { leadId: string }) => c.leadId === dupId),
    ).toBe(true);

    const addNote = await app.inject({
      method: "POST",
      url: `/api/leads/${dupId}/notes`,
      headers: { cookie: agent.cookie },
      payload: { body: "Duplicate lead note retained post-merge" },
    });
    expect(addNote.statusCode).toBe(201);

    const mergeRes = await app.inject({
      method: "POST",
      url: `/api/leads/${primaryId}/merge`,
      headers: { cookie: agent.cookie },
      payload: {
        duplicateLeadId: dupId,
        fieldChoices: {
          fullName: "primary",
          locality: "primary",
          phone: "primary",
          email: "primary",
          preferredLanguage: "primary",
        },
      },
    });
    expect(mergeRes.statusCode).toBe(200);
    const mergedDetail = mergeRes.json();
    const timelineSummaries = mergedDetail.timeline.map(
      (e: { summary: string }) => e.summary,
    );
    expect(
      timelineSummaries.some((s: string) =>
        s.includes("Duplicate lead note retained post-merge"),
      ),
    ).toBe(true);
    expect(
      mergedDetail.timeline.some(
        (e: { eventType: string }) => e.eventType === "re_enquired",
      ),
    ).toBe(true);
    expect(
      mergedDetail.timeline.some(
        (e: { eventType: string }) => e.eventType === "merged",
      ),
    ).toBe(true);
  });
});
