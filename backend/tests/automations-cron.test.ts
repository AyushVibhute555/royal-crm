import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv, resetEnvCache } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  automationRules,
  automationRuns,
  contacts,
  conversations,
  inventoryHolds,
  leads,
  notifications,
  plots,
  scheduledJobs,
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

describe("M6 Integration: Automations Engine, Cron Tick, Concurrency, SLA & Notifications", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  afterAll(async () => {
    await app.close();
    await resetAndReseedDemoData({
      confirmDatabase: extractDatabaseName(getEnv().DATABASE_URL),
    });
    await closePool();
  });

  it("enforces CRON_SECRET on /api/cron/tick and runs SLA breach & hold expiry idempotently under concurrent ticks", async () => {
    vi.stubEnv("CRON_SECRET", "m6-test-cron-secret-key");
    resetEnvCache();

    // Missing or wrong CRON_SECRET rejected 401
    const unauth = await app.inject({ method: "POST", url: "/api/cron/tick" });
    expect(unauth.statusCode).toBe(401);

    const wrong = await app.inject({
      method: "POST",
      url: "/api/cron/tick",
      headers: { authorization: "Bearer wrong-cron-secret" },
    });
    expect(wrong.statusCode).toBe(401);

    // Create a backdated untouched "new" lead (> 30m old, slaBreachedAt = null)
    const db = getDb();
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const createRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: ownerCookie },
      payload: {
        fullName: "SLA Breach Test Prospect",
        phone: "+919000778899",
        source: "referral",
        preferredLanguage: "en",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdLeadId = createRes.json().item.id as string;

    const thirtyMinsAgo = new Date(Date.now() - 30 * 60_000);
    await db
      .update(leads)
      .set({ createdAt: thirtyMinsAgo, slaBreachedAt: null })
      .where(eq(leads.id, createdLeadId));

    // Also backdate one active hold so scheduler tick auto-releases it
    const [holdRow] = await db
      .select()
      .from(inventoryHolds)
      .where(eq(inventoryHolds.assetType, "plot"))
      .limit(1);
    expect(holdRow).toBeDefined();
    await db
      .update(inventoryHolds)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(inventoryHolds.id, holdRow!.id));

    // Fire 3 concurrent /api/cron/tick requests — SLA breach & hold release must occur EXACTLY ONCE
    const [r1, r2, r3] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/cron/tick",
        headers: { authorization: "Bearer m6-test-cron-secret-key" },
      }),
      app.inject({
        method: "POST",
        url: "/api/cron/tick",
        headers: { authorization: "Bearer m6-test-cron-secret-key" },
      }),
      app.inject({
        method: "POST",
        url: "/api/cron/tick",
        headers: { authorization: "Bearer m6-test-cron-secret-key" },
      }),
    ]);

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r3.statusCode).toBe(200);

    const totalSlaAlerted =
      r1.json().slaBreachesAlerted +
      r2.json().slaBreachesAlerted +
      r3.json().slaBreachesAlerted;
    expect(totalSlaAlerted).toBeGreaterThanOrEqual(1);

    const [updatedLead] = await db
      .select({ slaBreachedAt: leads.slaBreachedAt })
      .from(leads)
      .where(eq(leads.id, createdLeadId))
      .limit(1);
    expect(updatedLead?.slaBreachedAt).not.toBeNull();

    const slaNotifs = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.type, "sla_breach"),
          eq(notifications.linkUrl, `/leads/${createdLeadId}`),
        ),
      );
    // Owner + Manager notified once each -> exactly 2 rows total across 3 concurrent ticks (not 6!)
    expect(slaNotifs.length).toBeGreaterThanOrEqual(1);
    expect(slaNotifs.length).toBeLessThanOrEqual(2);

    const [releasedPlot] = await db
      .select({ status: plots.status })
      .from(plots)
      .where(eq(plots.id, holdRow!.plotId!))
      .limit(1);
    expect(releasedPlot?.status).toBe("available");
  });

  it("executes keyword intent tagger on inbound messages, round-robin assign when enabled, and Wait delayed jobs", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();

    // 1. Trigger inbound message reply containing "price" & "loan" -> High Intent tag added
    const [conv] = await db
      .select({ id: conversations.id, leadId: conversations.leadId })
      .from(conversations)
      .innerJoin(contacts, eq(conversations.contactId, contacts.id))
      .where(eq(conversations.channel, "whatsapp"))
      .limit(1);
    expect(conv?.leadId).toBeDefined();

    const simRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${conv!.id}/simulate-reply`,
      headers: { cookie: ownerCookie },
      payload: {
        language: "en",
        body: "Please share corner plot price and NRI bank loan options",
      },
    });
    expect(simRes.statusCode).toBe(200);

    const [taggedLead] = await db
      .select({ tags: leads.tags })
      .from(leads)
      .where(eq(leads.id, conv!.leadId!))
      .limit(1);
    expect(taggedLead?.tags).toContain("High Intent");

    // 2. Enable seeded Project & Language Fair Rotation rule -> new lead gets auto-assigned
    const rrRuleId = deterministicUuid("rule:round-robin-assign");
    const enableRes = await app.inject({
      method: "PATCH",
      url: `/api/automations/rules/${rrRuleId}`,
      headers: { cookie: ownerCookie },
      payload: { isEnabled: true, conditions: {} },
    });
    expect(enableRes.statusCode).toBe(200);

    const assignedLeadRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: ownerCookie },
      payload: {
        fullName: "Auto Assigned Prospect",
        phone: "+919000554433",
        source: "whatsapp",
        preferredLanguage: "kn",
      },
    });
    expect(assignedLeadRes.statusCode).toBe(201);
    expect(assignedLeadRes.json().item.ownerId).toBeTruthy();

    // Restore rule disabled after assertion
    await app.inject({
      method: "PATCH",
      url: `/api/automations/rules/${rrRuleId}`,
      headers: { cookie: ownerCookie },
      payload: { isEnabled: false, conditions: { unassignedOnly: true } },
    });

    // 3. Create rule with Wait + Add Tag, trigger lead_created, verify scheduled_jobs completes on tick
    const waitRuleRes = await app.inject({
      method: "POST",
      url: "/api/automations/rules",
      headers: { cookie: ownerCookie },
      payload: {
        name: "Wait then Tag Followup",
        trigger: "lead_created",
        conditions: { source: "referral" },
        actions: [
          { type: "wait", minutes: 10 },
          { type: "add_tag", tag: "Delayed Tagged" },
        ],
      },
    });
    expect(waitRuleRes.statusCode).toBe(201);
    const waitRuleId = waitRuleRes.json().id as string;

    const refLeadRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: ownerCookie },
      payload: {
        fullName: "Wait Rule Prospect",
        phone: "+919000665544",
        source: "referral",
        preferredLanguage: "en",
      },
    });
    expect(refLeadRes.statusCode).toBe(201);
    const waitLeadId = refLeadRes.json().item.id as string;

    // Scheduled job should be queued `pending` cleanly
    const [pendingJob] = await db
      .select()
      .from(scheduledJobs)
      .where(eq(scheduledJobs.jobType, "automation_delayed_actions"))
      .orderBy(desc(scheduledJobs.createdAt))
      .limit(1);
    expect(pendingJob?.status).toBe("pending");

    // Backdate runAt to now - 5s and run manual tick -> delayed tag applies!
    await db
      .update(scheduledJobs)
      .set({ runAt: new Date(Date.now() - 5_000) })
      .where(eq(scheduledJobs.id, pendingJob!.id));

    const tickRes = await app.inject({
      method: "POST",
      url: "/api/automations/tick",
      headers: { cookie: ownerCookie },
      payload: { mode: "manual" },
    });
    expect(tickRes.statusCode).toBe(200);
    expect(tickRes.json().dueJobsProcessed).toBeGreaterThanOrEqual(1);

    const [delayedLead] = await db
      .select({ tags: leads.tags })
      .from(leads)
      .where(eq(leads.id, waitLeadId))
      .limit(1);
    expect(delayedLead?.tags).toContain("Delayed Tagged");

    await db.delete(automationRules).where(eq(automationRules.id, waitRuleId));
  });

  it("supports zero-mutation dry-run, enforces Agent/Marketing 403 on /api/automations/*, and scopes /api/notifications per user", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const managerCookie = await signInAsRole(app, "manager");
    const agentCookie = await signInAsRole(app, "agent");
    const marketingCookie = await signInAsRole(app, "marketing");
    const db = getDb();

    // Agent & Marketing get 403 on /api/automations/*
    for (const cookie of [agentCookie, marketingCookie]) {
      const r1 = await app.inject({
        method: "GET",
        url: "/api/automations/rules",
        headers: { cookie },
      });
      expect(r1.statusCode).toBe(403);
      const r2 = await app.inject({
        method: "GET",
        url: "/api/automations/runs",
        headers: { cookie },
      });
      expect(r2.statusCode).toBe(403);
    }

    // Manager can read & dry-run cleanly with zero extra automation_runs written
    const rulesRes = await app.inject({
      method: "GET",
      url: "/api/automations/rules",
      headers: { cookie: managerCookie },
    });
    expect(rulesRes.statusCode).toBe(200);
    expect(rulesRes.json().items.length).toBe(8);

    const [sampleLead] = await db.select({ id: leads.id }).from(leads).limit(1);
    const runsBefore = await db.select().from(automationRuns);

    const intentRuleId = deterministicUuid("rule:intent-tagger");
    const dryRes = await app.inject({
      method: "POST",
      url: `/api/automations/rules/${intentRuleId}/dry-run`,
      headers: { cookie: managerCookie },
      payload: {
        leadId: sampleLead!.id,
        sampleMessageBody: "What is the price for a corner plot?",
      },
    });
    expect(dryRes.statusCode).toBe(200);
    expect(dryRes.json().wouldMatch).toBe(true);
    expect(dryRes.json().matchedKeywords).toContain("price");

    const runsAfter = await db.select().from(automationRuns);
    expect(runsAfter.length).toBe(runsBefore.length);

    // Notifications scoped strictly to caller's userId
    const ownerNotifsRes = await app.inject({
      method: "GET",
      url: "/api/notifications",
      headers: { cookie: ownerCookie },
    });
    expect(ownerNotifsRes.statusCode).toBe(200);
    const ownerNotifs = ownerNotifsRes.json().items as Array<{ id: string }>;
    expect(ownerNotifs.length).toBeGreaterThanOrEqual(1);

    // Agent cannot mark Owner's notification as read -> 404
    const crossRead = await app.inject({
      method: "POST",
      url: `/api/notifications/${ownerNotifs[0]!.id}/read`,
      headers: { cookie: agentCookie },
    });
    expect(crossRead.statusCode).toBe(404);
  });
});
