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

    // Agent gets 404 when requesting another agent's lead by ID
    const foreignLead = ownerData.items.find(
      (i: { ownerId: string | null }) => i.ownerId && i.ownerId !== agent.user.id,
    );
    expect(foreignLead).toBeTruthy();
    const forbiddenDetail = await app.inject({
      method: "GET",
      url: `/api/leads/${foreignLead.id}`,
      headers: { cookie: agent.cookie },
    });
    expect(forbiddenDetail.statusCode).toBe(404);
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

  it("STEP 0 security review: 404 on foreign IDs, redacted duplicate signals, bulk/assign guards, 403 marketing matrix, and scoped saved views", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");

    const ownerList = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=20",
      headers: { cookie: owner.cookie },
    });
    const foreignLead = ownerList
      .json()
      .items.find(
        (i: { ownerId: string | null }) =>
          i.ownerId && i.ownerId !== agent.user.id,
      );
    expect(foreignLead).toBeTruthy();

    const agentList = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=5",
      headers: { cookie: agent.cookie },
    });
    const ownLead = agentList.json().items[0];
    expect(ownLead).toBeTruthy();

    // (a) Agent gets 404 on another agent's lead ID for detail, patch, notes, tasks, reveal, duplicates, merge
    const foreignEndpoints: Array<{
      method: "GET" | "POST" | "PATCH" | "DELETE";
      url: string;
      payload?: Record<string, unknown>;
    }> = [
      { method: "GET", url: `/api/leads/${foreignLead.id}` },
      {
        method: "PATCH",
        url: `/api/leads/${foreignLead.id}`,
        payload: { locality: "Whitefield" },
      },
      {
        method: "POST",
        url: `/api/leads/${foreignLead.id}/notes`,
        payload: { body: "Attempted cross-agent note" },
      },
      { method: "GET", url: `/api/leads/${foreignLead.id}/tasks` },
      {
        method: "POST",
        url: `/api/leads/${foreignLead.id}/tasks`,
        payload: {
          title: "Attempted task",
          dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      },
      {
        method: "POST",
        url: `/api/leads/${foreignLead.id}/reveal`,
        payload: { reason: "Unauthorized reveal" },
      },
      { method: "GET", url: `/api/leads/${foreignLead.id}/duplicates` },
      {
        method: "POST",
        url: `/api/leads/${ownLead.id}/merge`,
        payload: {
          duplicateLeadId: foreignLead.id,
          fieldChoices: { fullName: "primary" },
        },
      },
    ];
    for (const ep of foreignEndpoints) {
      const res = await app.inject({
        method: ep.method,
        url: ep.url,
        headers: { cookie: agent.cookie },
        ...(ep.payload ? { payload: ep.payload } : {}),
      });
      expect(res.statusCode).toBe(404);
    }

    // (b) Duplicate check and create-lead never leak name, owner, or contact details of leads caller cannot access
    const foreignSuffix = randomUUID().slice(0, 8);
    const foreignDupPhone = `9887${Math.floor(100000 + Math.random() * 899999)}`;
    const foreignDupName = `SecretOwnerBuyer ${foreignSuffix}`;
    const createForeign = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: owner.cookie },
      payload: {
        fullName: foreignDupName,
        phone: foreignDupPhone,
        email: `secret.${foreignSuffix}@example.invalid`,
        locality: "Hebbal",
        ownerId: owner.user.id,
        source: "meta",
      },
    });
    expect(createForeign.statusCode).toBe(201);
    const foreignCreatedId = createForeign.json().item.id as string;
    createdLeadIds.push(foreignCreatedId);
    createdContactIds.push(createForeign.json().item.contact.id as string);

    // Exact match under another owner returns 409 generic message with zero foreign lead info
    const agentExactCreate = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Retry Buyer ${foreignSuffix}`,
        phone: foreignDupPhone,
        locality: "Hebbal",
        source: "google",
      },
    });
    expect(agentExactCreate.statusCode).toBe(409);
    const exactBodyText = agentExactCreate.body;
    expect(agentExactCreate.json().error.message).toMatch(
      /possible duplicate exists, ask a manager/i,
    );
    expect(exactBodyText).not.toContain(foreignDupName);
    expect(exactBodyText).not.toContain(foreignCreatedId);
    expect(exactBodyText).not.toContain(owner.user.id);
    expect(exactBodyText).not.toContain(foreignDupPhone);

    // Fuzzy match under another owner returns generic duplicateWarning, and /duplicates hides the candidate
    const agentFuzzyCreate = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: foreignDupName,
        phone: `9886${Math.floor(100000 + Math.random() * 899999)}`,
        locality: "Hebbal",
        source: "referral",
      },
    });
    expect(agentFuzzyCreate.statusCode).toBe(201);
    const agentOwnedId = agentFuzzyCreate.json().item.id as string;
    createdLeadIds.push(agentOwnedId);
    createdContactIds.push(agentFuzzyCreate.json().item.contact.id as string);
    expect(agentFuzzyCreate.json().duplicateWarning).toMatch(
      /possible duplicate exists, ask a manager/i,
    );

    const agentDupCheck = await app.inject({
      method: "GET",
      url: `/api/leads/${agentOwnedId}/duplicates`,
      headers: { cookie: agent.cookie },
    });
    expect(agentDupCheck.statusCode).toBe(200);
    const dupCheckJson = agentDupCheck.json();
    expect(dupCheckJson.items).toEqual([]);
    expect(dupCheckJson.restrictedWarning).toMatch(
      /possible duplicate exists, ask a manager/i,
    );
    expect(agentDupCheck.body).not.toContain(foreignCreatedId);
    expect(agentDupCheck.body).not.toContain(owner.user.id);
    expect(agentDupCheck.body).not.toContain(foreignDupPhone);

    // (c) Agent cannot assign leads to others or bulk-assign/bulk-stage unowned leads
    const createReassigned = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Blocked Assign ${foreignSuffix}`,
        ownerId: owner.user.id,
        source: "offline",
      },
    });
    expect(createReassigned.statusCode).toBe(403);

    const patchReassign = await app.inject({
      method: "PATCH",
      url: `/api/leads/${ownLead.id}`,
      headers: { cookie: agent.cookie },
      payload: { ownerId: owner.user.id },
    });
    expect(patchReassign.statusCode).toBe(403);

    const bulkAssign = await app.inject({
      method: "POST",
      url: "/api/leads/bulk",
      headers: { cookie: agent.cookie },
      payload: {
        leadIds: [ownLead.id],
        action: "assign",
        ownerId: owner.user.id,
      },
    });
    expect(bulkAssign.statusCode).toBe(403);

    // Even a mixed array [ownLead, foreignLead] is refused cleanly with 403
    const bulkMixedStage = await app.inject({
      method: "POST",
      url: "/api/leads/bulk",
      headers: { cookie: agent.cookie },
      payload: {
        leadIds: [ownLead.id, foreignLead.id],
        action: "change_stage",
        stage: "contacted",
      },
    });
    expect(bulkMixedStage.statusCode).toBe(403);

    // (d) Marketing gets 403 on every lead endpoint
    const dummyId = randomUUID();
    const marketingEndpoints: Array<{
      method: "GET" | "POST" | "PATCH" | "DELETE";
      url: string;
      payload?: Record<string, unknown>;
    }> = [
      { method: "GET", url: "/api/leads" },
      {
        method: "POST",
        url: "/api/leads",
        payload: { fullName: "Mkt Blocked" },
      },
      { method: "GET", url: "/api/leads/options" },
      { method: "GET", url: "/api/leads/views" },
      {
        method: "POST",
        url: "/api/leads/views",
        payload: {
          name: "Mkt View",
          columnsJson: ["fullName"],
          sortJson: { sortBy: "createdAt", sortDir: "desc" },
        },
      },
      { method: "DELETE", url: `/api/leads/views/${dummyId}` },
      {
        method: "POST",
        url: "/api/leads/bulk",
        payload: {
          leadIds: [ownLead.id],
          action: "change_stage",
          stage: "contacted",
        },
      },
      { method: "GET", url: `/api/leads/${ownLead.id}` },
      {
        method: "PATCH",
        url: `/api/leads/${ownLead.id}`,
        payload: { locality: "Test" },
      },
      {
        method: "POST",
        url: `/api/leads/${ownLead.id}/reveal`,
        payload: {},
      },
      {
        method: "POST",
        url: `/api/leads/${ownLead.id}/notes`,
        payload: { body: "Blocked" },
      },
      { method: "GET", url: `/api/leads/${ownLead.id}/tasks` },
      {
        method: "POST",
        url: `/api/leads/${ownLead.id}/tasks`,
        payload: {
          title: "Blocked",
          dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      },
      {
        method: "PATCH",
        url: `/api/leads/${ownLead.id}/tasks/${dummyId}`,
        payload: { status: "completed" },
      },
      { method: "DELETE", url: `/api/leads/${ownLead.id}/tasks/${dummyId}` },
      { method: "GET", url: `/api/leads/${ownLead.id}/duplicates` },
      {
        method: "POST",
        url: `/api/leads/${ownLead.id}/merge`,
        payload: {
          duplicateLeadId: ownLead.id,
          fieldChoices: { fullName: "primary" },
        },
      },
    ];
    for (const ep of marketingEndpoints) {
      const res = await app.inject({
        method: ep.method,
        url: ep.url,
        headers: { cookie: marketing.cookie },
        ...(ep.payload ? { payload: ep.payload } : {}),
      });
      expect(res.statusCode).toBe(403);
    }

    // (e) Saved views are scoped per user and role
    const agentSharedAttempt = await app.inject({
      method: "POST",
      url: "/api/leads/views",
      headers: { cookie: agent.cookie },
      payload: {
        name: "Unauthorized Shared View",
        isShared: true,
        filtersJson: {},
        columnsJson: ["fullName"],
        sortJson: { sortBy: "createdAt", sortDir: "desc" },
      },
    });
    expect(agentSharedAttempt.statusCode).toBe(403);

    const mgrPrivateCreate = await app.inject({
      method: "POST",
      url: "/api/leads/views",
      headers: { cookie: manager.cookie },
      payload: {
        name: `Manager Private ${foreignSuffix}`,
        isShared: false,
        filtersJson: { stage: "qualified" },
        columnsJson: ["fullName"],
        sortJson: { sortBy: "createdAt", sortDir: "desc" },
      },
    });
    expect(mgrPrivateCreate.statusCode).toBe(201);
    const mgrViewId = mgrPrivateCreate.json().id as string;

    try {
      const agentViews = await app.inject({
        method: "GET",
        url: "/api/leads/views",
        headers: { cookie: agent.cookie },
      });
      expect(agentViews.statusCode).toBe(200);
      expect(
        agentViews
          .json()
          .items.some((v: { id: string }) => v.id === mgrViewId),
      ).toBe(false);

      const agentDeleteMgrView = await app.inject({
        method: "DELETE",
        url: `/api/leads/views/${mgrViewId}`,
        headers: { cookie: agent.cookie },
      });
      expect(agentDeleteMgrView.statusCode).toBe(404);
    } finally {
      await app.inject({
        method: "DELETE",
        url: `/api/leads/views/${mgrViewId}`,
        headers: { cookie: manager.cookie },
      });
    }
  });
});
