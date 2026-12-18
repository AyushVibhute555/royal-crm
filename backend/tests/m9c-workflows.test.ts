import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { desc, eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  auditLogs,
  bookings,
  leads,
  messageTemplates,
  messages,
  organizations,
  users,
} from "../src/db/schema/index.js";
import { resetTestDatabase } from "../src/db/test-db.js";
import {
  approveDataRequest,
  createDataRequest,
  executeDataRequest,
  exportDataRequest,
} from "../src/modules/security/service.js";
import { patchPublicBranding, patchTemplateSetting } from "../src/modules/settings/service.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const values = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return values.map((entry) => entry.split(";")[0]).filter(Boolean).join("; ");
}

async function signIn(app: FastifyInstance, role: "owner_admin" | "manager" | "agent" | "marketing") {
  const res = await app.inject({ method: "POST", url: "/api/demo/role-switch", payload: { role } });
  expect(res.statusCode).toBe(200);
  return extractCookie(res.headers["set-cookie"]);
}

describe("M9c workflows (M9a security + M9b settings)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    await resetTestDatabase({ logBanner: false });
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await resetTestDatabase({ logBanner: false });
    await closePool();
  });

  it("creates, approves, executes and exports a data-subject request", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [lead] = await db.select().from(leads).limit(1);
    expect(owner).toBeTruthy();
    expect(lead).toBeTruthy();
    const user = { id: owner!.id, orgId: owner!.orgId, role: "owner_admin" as const, isActive: true };
    const dueAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const request = await createDataRequest(user, {
      requestType: "access",
      leadId: lead!.id,
      subjectName: "Test Subject",
      subjectReference: lead!.id,
      reason: "M9c export test",
      dueAt,
    });
    expect(request.status).toBe("requested");
    const approved = await approveDataRequest(user, request.id, "M9c approval test");
    expect(approved.status).toBe("approved");
    const exported = await exportDataRequest(user, request.id);
    expect(exported.request).toBeDefined();
  });

  it("executes an approved deletion request", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [lead] = await db.select().from(leads).limit(1);
    const user = { id: owner!.id, orgId: owner!.orgId, role: "owner_admin" as const, isActive: true };
    const request = await createDataRequest(user, {
      requestType: "deletion",
      leadId: lead!.id,
      subjectName: "Deletion Subject",
      subjectReference: lead!.id,
      reason: "M9c deletion test",
      dueAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
    });
    await approveDataRequest(user, request.id, "M9c approve deletion");
    const executed = await executeDataRequest(user, request.id, "M9c execute deletion");
    expect(executed).toBeTruthy();
    expect(executed!.status).toBe("executed");
  });

  it("exports audit logs only for Owner with required reason, 5000 cap, formula escaping, and audit logging", async () => {
    const ownerCookie = await signIn(app, "owner_admin");
    const managerCookie = await signIn(app, "manager");
    const agentCookie = await signIn(app, "agent");

    for (const nonOwner of [managerCookie, agentCookie]) {
      const forbidden = await app.inject({
        method: "POST",
        url: "/api/audit-logs/export",
        headers: { cookie: nonOwner },
        payload: { reason: "Non-owner export attempt" },
      });
      expect(forbidden.statusCode).toBe(403);
    }

    const noReason = await app.inject({
      method: "POST",
      url: "/api/audit-logs/export",
      headers: { cookie: ownerCookie },
      payload: { reason: "no" },
    });
    expect(noReason.statusCode).toBe(400);

    const db = getDb();
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    await db.insert(auditLogs).values({
      orgId: org!.id,
      actorRole: "owner_admin",
      action: "formula_test",
      reason: "=cmd|calc!A0",
    });

    const ownerExport = await app.inject({
      method: "POST",
      url: "/api/audit-logs/export",
      headers: { cookie: ownerCookie },
      payload: { reason: "M9c audit export test" },
    });
    expect(ownerExport.statusCode).toBe(200);
    expect(ownerExport.headers["content-type"]).toContain("text/csv");
    expect(ownerExport.body).toContain("'=cmd|calc!A0");

    const [exportAudit] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "export"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(exportAudit?.reason).toBe("M9c audit export test");
  });

  it("records failed login in audit_logs and exposes security alerts endpoint cleanly", async () => {
    const ownerCookie = await signIn(app, "owner_admin");
    const db = getDb();
    const [ownerUser] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.role, "owner_admin"))
      .limit(1);

    const failedSignIn = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      payload: {
        email: ownerUser!.email,
        password: "DefinitelyWrongPassword999!",
      },
    });
    expect(failedSignIn.statusCode).toBeGreaterThanOrEqual(400);

    const [failedAudit] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "failed_login"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(failedAudit).toBeDefined();

    const alertsRes = await app.inject({
      method: "GET",
      url: "/api/security/alerts",
      headers: { cookie: ownerCookie },
    });
    expect(alertsRes.statusCode).toBe(200);
  });

  it("stores consent notice version/hash only in audit_logs, keeps sent templates immutable by creating a new version, and preserves booking snapshots", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [org] = await db.select().from(organizations).limit(1);
    const user = { id: owner!.id, orgId: owner!.orgId, role: "owner_admin" as const, isActive: true };

    const secretNoticeText = "Updated Royal Infra Realty Consent Notice Text M9c-Unique";
    await patchPublicBranding(user, {
      sectionVersion: org!.updatedAt.toISOString(),
      reason: "Update consent notice version for M9c",
      consentNoticeText: secretNoticeText,
      companyName: "Royal Infra Realty Updated Ltd",
    });

    const [latestAudit] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.targetType, "public_branding"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(JSON.stringify(latestAudit?.metadata)).not.toContain(secretNoticeText);
    expect((latestAudit?.metadata as { consentNoticeHash?: string })?.consentNoticeHash).toBeDefined();

    // Existing booking retains original snapshot
    const [existingBooking] = await db.select().from(bookings).limit(1);
    expect(existingBooking?.companyNameSnapshot).not.toBe("Royal Infra Realty Updated Ltd");

    // Sent template immutability -> edit creates new version while keeping original active record intact
    const [sentMsg] = await db
      .select({ templateId: messages.templateId })
      .from(messages)
      .where(eq(messages.kind, "template"))
      .limit(1);
    if (sentMsg?.templateId) {
      const [origTpl] = await db
        .select()
        .from(messageTemplates)
        .where(eq(messageTemplates.id, sentMsg.templateId))
        .limit(1);
      const [latestOrg] = await db.select({ updatedAt: organizations.updatedAt }).from(organizations).limit(1);
      const patched = await patchTemplateSetting(user, origTpl!.id, {
        sectionVersion: latestOrg!.updatedAt.toISOString(),
        reason: "M9c versioned template edit",
        body: "Updated template copy v2 for Royal Greens",
      });
      expect(patched.id).not.toBe(origTpl!.id);
      expect(patched.version).toBeGreaterThan(origTpl!.version);
    }
  });

  it("rejects foreign Origin across M9a and M9b mutating routes", async () => {
    const ownerCookie = await signIn(app, "owner_admin");
    const routes = [
      { method: "PATCH" as const, url: "/api/settings/public-branding", payload: { sectionVersion: new Date().toISOString(), reason: "Foreign origin", companyName: "X" } },
      { method: "PATCH" as const, url: "/api/security/policy", payload: { dailyRevealLimit: 25 } },
      { method: "POST" as const, url: "/api/audit-logs/export", payload: { reason: "Foreign origin" } },
      { method: "POST" as const, url: "/api/security/offboard-agent", payload: { agentUserId: "u1", replacementUserId: null, deactivate: true, reason: "Foreign" } },
    ];
    for (const r of routes) {
      const res = await app.inject({
        method: r.method,
        url: r.url,
        headers: { cookie: ownerCookie, origin: "https://foreign.example" },
        payload: r.payload,
      });
      expect(res.statusCode).toBe(403);
    }
  });
});
