import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv, resetEnvCache } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  leads,
  notifications,
  projects,
  siteVisits,
  tasks,
  users,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import { computeEventRoi } from "../src/modules/events/roi.js";
import {
  getIstDateString,
  hasRemainingSlotCapacity,
} from "../src/modules/visits/visits.helpers.js";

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

describe("M7 Unit: Site Visit Slot Helpers & Event ROI Calculator", () => {
  it("converts UTC timestamps near midnight into IST YYYY-MM-DD business date", () => {
    // 2026-06-15 19:00 UTC is 2026-06-16 00:30 IST
    expect(getIstDateString(new Date("2026-06-15T19:00:00.000Z"))).toBe("2026-06-16");
    // 2026-06-15 18:00 UTC is 2026-06-15 23:30 IST
    expect(getIstDateString(new Date("2026-06-15T18:00:00.000Z"))).toBe("2026-06-15");
  });

  it("enforces remaining slot capacity safely", () => {
    expect(hasRemainingSlotCapacity({ activeBookingsCount: 1, slotCapacity: 2 })).toBe(true);
    expect(hasRemainingSlotCapacity({ activeBookingsCount: 2, slotCapacity: 2 })).toBe(false);
    expect(hasRemainingSlotCapacity({ activeBookingsCount: 3, slotCapacity: 2 })).toBe(false);
    expect(hasRemainingSlotCapacity({ activeBookingsCount: 0, slotCapacity: 0 })).toBe(true);
  });

  it("computes integer INR event ROI and returns null for zero denominators", () => {
    const emptyRoi = computeEventRoi({
      budgetInr: 200_000,
      registrationsCount: 0,
      checkedInCount: 0,
      attributedVisitsCount: 0,
      attributedBookingsCount: 0,
    });
    expect(emptyRoi.attendancePct).toBeNull();
    expect(emptyRoi.costPerRegistrationInr).toBeNull();
    expect(emptyRoi.costPerAttendeeInr).toBeNull();
    expect(emptyRoi.costPerVisitInr).toBeNull();
    expect(emptyRoi.costPerBookingInr).toBeNull();

    const activeRoi = computeEventRoi({
      budgetInr: 250_000,
      registrationsCount: 25,
      checkedInCount: 20,
      attributedVisitsCount: 10,
      attributedBookingsCount: 2,
    });
    expect(activeRoi.attendancePct).toBe(80);
    expect(activeRoi.costPerRegistrationInr).toBe(10_000);
    expect(activeRoi.costPerAttendeeInr).toBe(12_500);
    expect(activeRoi.costPerVisitInr).toBe(25_000);
    expect(activeRoi.costPerBookingInr).toBe(125_000);
  });
});

describe("M7 Integration: Site Visits, Reminders, Events, Public Check-In & RBAC", () => {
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

  it("enforces slot capacity (409 SLOT_FULL), outcome side-effects, and RBAC on /api/visits", async () => {
    const db = getDb();
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const marketingCookie = await signInAsRole(app, "marketing");
    const agentCookie = await signInAsRole(app, "agent");

    // Marketing gets 403 on visits
    const mktRes = await app.inject({
      method: "GET",
      url: "/api/visits",
      headers: { cookie: marketingCookie },
    });
    expect(mktRes.statusCode).toBe(403);

    // Pick a seeded agent user & a project
    const [agentUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.role, "agent"), eq(users.isActive, true)))
      .limit(1);
    expect(agentUser).toBeDefined();

    const [proj] = await db.select().from(projects).limit(1);
    expect(proj).toBeDefined();

    // Find one own lead vs one foreign lead for that agent
    const [ownLead] = await db
      .select()
      .from(leads)
      .where(eq(leads.ownerId, agentUser!.id))
      .limit(1);
    const allLeads = await db.select().from(leads).limit(80);
    const foreignLead = allLeads.find((l) => l.ownerId && l.ownerId !== agentUser!.id);
    expect(ownLead).toBeDefined();
    expect(foreignLead).toBeDefined();

    // Check which agent demo_role_switch signs in as via /api/session
    const sessRes = await app.inject({
      method: "GET",
      url: "/api/session",
      headers: { cookie: agentCookie },
    });
    const sessionUserId = (sessRes.json() as { user: { id: string } }).user.id;
    const sessionAgentLead = allLeads.find(
      (l) =>
        l.ownerId === sessionUserId &&
        ["new", "contacted", "qualified", "visit_scheduled"].includes(l.stage),
    );
    const foreignForSessionAgent = allLeads.find(
      (l) => l.ownerId && l.ownerId !== sessionUserId,
    );
    expect(sessionAgentLead).toBeDefined();
    expect(foreignForSessionAgent).toBeDefined();

    // Test slot capacity = 1 on a clean future date
    const slotAt = new Date(Date.now() + 9 * 86_400_000).toISOString();
    const firstVisitRes = await app.inject({
      method: "POST",
      url: "/api/visits",
      headers: { cookie: ownerCookie },
      payload: {
        leadId: sessionAgentLead!.id,
        projectId: proj!.id,
        scheduledAt: slotAt,
        slotLabel: "Morning 10:00 AM",
        capacity: 1,
        pickupPoint: "Indiranagar",
      },
    });
    expect(firstVisitRes.statusCode).toBe(201);
    const firstVisit = firstVisitRes.json() as { id: string };

    // Second booking in exact same IST date + project + slot must fail 409
    const overflowRes = await app.inject({
      method: "POST",
      url: "/api/visits",
      headers: { cookie: ownerCookie },
      payload: {
        leadId: foreignForSessionAgent!.id,
        projectId: proj!.id,
        scheduledAt: slotAt,
        slotLabel: "Morning 10:00 AM",
        capacity: 1,
        pickupPoint: "Hebbal",
      },
    });
    expect(overflowRes.statusCode).toBe(409);

    // Agent can see own visit with masked phone, gets 404 on foreign lead's visits
    const agentOwnVisits = await app.inject({
      method: "GET",
      url: `/api/visits/lead/${sessionAgentLead!.id}`,
      headers: { cookie: agentCookie },
    });
    expect(agentOwnVisits.statusCode).toBe(200);
    const ownItems = (
      agentOwnVisits.json() as {
        items: Array<{ id: string; isContactMasked: boolean; leadPhone: string | null }>;
      }
    ).items;
    expect(ownItems.some((v) => v.id === firstVisit.id)).toBe(true);
    expect(ownItems[0]!.isContactMasked).toBe(true);

    const agentForeignLeadVisits = await app.inject({
      method: "GET",
      url: `/api/visits/lead/${foreignForSessionAgent!.id}`,
      headers: { cookie: agentCookie },
    });
    expect(agentForeignLeadVisits.statusCode).toBe(404);

    // Outcome attended updates lead stage to visited & logs feedback
    const attendedRes = await app.inject({
      method: "PATCH",
      url: `/api/visits/${firstVisit.id}/outcome`,
      headers: { cookie: ownerCookie },
      payload: { outcome: "attended" },
    });
    expect(attendedRes.statusCode).toBe(200);
    expect((attendedRes.json() as { outcome: string }).outcome).toBe("attended");

    const [updatedLead] = await db
      .select({ stage: leads.stage })
      .from(leads)
      .where(eq(leads.id, sessionAgentLead!.id))
      .limit(1);
    expect(updatedLead?.stage).toBe("visited");

    const fbRes = await app.inject({
      method: "POST",
      url: `/api/visits/${firstVisit.id}/feedback`,
      headers: { cookie: ownerCookie },
      payload: { rating: 5, interestLevel: "high", notes: "Loved corner plot" },
    });
    expect(fbRes.statusCode).toBe(201);

    // Outcome no_show on a new visit creates a recovery follow-up task
    const secondSlotAt = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const visit2Res = await app.inject({
      method: "POST",
      url: "/api/visits",
      headers: { cookie: ownerCookie },
      payload: {
        leadId: foreignForSessionAgent!.id,
        projectId: proj!.id,
        scheduledAt: secondSlotAt,
        slotLabel: "Evening 04:30 PM",
        capacity: 4,
      },
    });
    expect(visit2Res.statusCode).toBe(201);
    const visit2Id = (visit2Res.json() as { id: string }).id;

    const noShowRes = await app.inject({
      method: "PATCH",
      url: `/api/visits/${visit2Id}/outcome`,
      headers: { cookie: ownerCookie },
      payload: { outcome: "no_show" },
    });
    expect(noShowRes.statusCode).toBe(200);

    const recoveryTasks = await db
      .select()
      .from(tasks)
      .where(eq(tasks.leadId, foreignForSessionAgent!.id));
    expect(
      recoveryTasks.some((t) => t.title.includes("No-show recovery")),
    ).toBe(true);
  });

  it("dispatches 24h and 2h visit reminders idempotently across concurrent cron ticks", async () => {
    vi.stubEnv("CRON_SECRET", "m7-visit-reminder-cron-secret");
    resetEnvCache();

    const db = getDb();
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const [proj] = await db.select().from(projects).limit(1);
    const [lead] = await db.select().from(leads).limit(1);

    // Create visit 45 minutes from now so both 24h and 2h reminders are due!
    const soonIso = new Date(Date.now() + 45 * 60_000).toISOString();
    const createRes = await app.inject({
      method: "POST",
      url: "/api/visits",
      headers: { cookie: ownerCookie },
      payload: {
        leadId: lead!.id,
        projectId: proj!.id,
        scheduledAt: soonIso,
        slotLabel: "Evening 04:30 PM",
        capacity: 6,
        pickupPoint: "Koramangala",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const visitId = (createRes.json() as { id: string }).id;

    const [t1, t2] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/cron/tick",
        headers: { authorization: "Bearer m7-visit-reminder-cron-secret" },
      }),
      app.inject({
        method: "POST",
        url: "/api/cron/tick",
        headers: { authorization: "Bearer m7-visit-reminder-cron-secret" },
      }),
    ]);

    expect(t1.statusCode).toBe(200);
    expect(t2.statusCode).toBe(200);

    const [visitAfter] = await db
      .select()
      .from(siteVisits)
      .where(eq(siteVisits.id, visitId))
      .limit(1);
    expect(visitAfter?.reminder24hSent).toBe(true);
    expect(visitAfter?.reminder2hSent).toBe(true);

    const reminderNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.type, "visit_reminder_2h"));
    expect(reminderNotifs.length).toBeGreaterThanOrEqual(1);
  });

  it("creates events with auto-landing pages, masks contacts for Marketing, blocks Agent 403, and runs privacy-safe public QR check-in", async () => {
    const db = getDb();
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const marketingCookie = await signInAsRole(app, "marketing");
    const agentCookie = await signInAsRole(app, "agent");

    // Agent blocked 403 from events
    const agentRes = await app.inject({
      method: "GET",
      url: "/api/events",
      headers: { cookie: agentCookie },
    });
    expect(agentRes.statusCode).toBe(403);

    const [proj] = await db.select().from(projects).limit(1);
    const createRes = await app.inject({
      method: "POST",
      url: "/api/events",
      headers: { cookie: ownerCookie },
      payload: {
        title: "Nandi Valley Weekend Investor Expo",
        venue: "Taj West End",
        city: "Bengaluru",
        startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        capacity: 80,
        budgetInr: 180_000,
        projectId: proj!.id,
        createLandingPage: true,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as {
      event: { id: string; landingPageId: string | null; landingPageSlug: string | null };
      landingPageAutoCreated: boolean;
    };
    expect(created.landingPageAutoCreated).toBe(true);
    expect(created.event.landingPageSlug).toBeTruthy();

    // Register attendee
    const regRes = await app.inject({
      method: "POST",
      url: `/api/events/${created.event.id}/registrations`,
      headers: { cookie: ownerCookie },
      payload: {
        attendeeName: "Priya Deshmukh",
        phone: "+91 98450 55443",
      },
    });
    expect(regRes.statusCode).toBe(201);
    const regJson = regRes.json() as {
      registration: { id: string; qrToken: string; phoneDisplay: string; phoneMasked: boolean };
    };
    expect(regJson.registration.phoneMasked).toBe(false);
    expect(regJson.registration.qrToken).toMatch(/^RIR-EVT-/);

    // Marketing sees masked attendee phone on event detail
    const mktDetail = await app.inject({
      method: "GET",
      url: `/api/events/${created.event.id}`,
      headers: { cookie: marketingCookie },
    });
    expect(mktDetail.statusCode).toBe(200);
    const mktBody = mktDetail.json() as {
      registrations: Array<{ phoneDisplay: string; phoneMasked: boolean }>;
    };
    expect(mktBody.registrations[0]?.phoneMasked).toBe(true);
    expect(mktBody.registrations[0]?.phoneDisplay).not.toContain("9845055443");

    // Public header endpoint exposes no PII
    const pubInfo = await app.inject({
      method: "GET",
      url: `/api/public/checkin/${created.event.id}`,
    });
    expect(pubInfo.statusCode).toBe(200);
    expect(JSON.stringify(pubInfo.json())).not.toContain("98450");

    // Public lookup returns masked phone only
    const lookupRes = await app.inject({
      method: "POST",
      url: `/api/public/checkin/${created.event.id}/lookup`,
      payload: { query: "Priya" },
    });
    expect(lookupRes.statusCode).toBe(200);
    const lookupJson = lookupRes.json() as {
      matches: Array<{ registrationId: string; attendeeName: string; phoneMasked: string }>;
    };
    expect(lookupJson.matches.length).toBe(1);
    expect(lookupJson.matches[0]?.phoneMasked).not.toContain("98450");

    // Public confirm is idempotent
    const confirm1 = await app.inject({
      method: "POST",
      url: `/api/public/checkin/${created.event.id}/confirm`,
      payload: { qrToken: regJson.registration.qrToken },
    });
    expect(confirm1.statusCode).toBe(200);
    expect((confirm1.json() as { alreadyCheckedIn: boolean }).alreadyCheckedIn).toBe(false);

    const confirm2 = await app.inject({
      method: "POST",
      url: `/api/public/checkin/${created.event.id}/confirm`,
      payload: { qrToken: regJson.registration.qrToken },
    });
    expect(confirm2.statusCode).toBe(200);
    expect((confirm2.json() as { alreadyCheckedIn: boolean }).alreadyCheckedIn).toBe(true);
  });
});
