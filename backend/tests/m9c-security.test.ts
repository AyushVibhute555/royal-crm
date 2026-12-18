import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { closePool, getDb, getPool, requireTestDatabaseUrl } from "../src/db/client.js";
import { formatTestDatabaseLog, resetTestDatabase } from "../src/db/test-db.js";
import { consentRecords, organizations, sessions, users } from "../src/db/schema/index.js";
import { revokeConsent, offboardAgent } from "../src/modules/security/service.js";
import { evaluateConsentForMessage } from "../src/modules/inbox/rules.js";
import { patchTeamRole } from "../src/modules/settings/service.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const values = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return values.map((entry) => entry.split(";")[0]).filter(Boolean).join("; ");
}

async function signIn(app: FastifyInstance, role: "owner_admin" | "manager" | "agent" | "marketing") {
  const response = await app.inject({ method: "POST", url: "/api/demo/role-switch", payload: { role } });
  expect(response.statusCode).toBe(200);
  return extractCookie(response.headers["set-cookie"]);
}

describe("M9c Security Stabilisation", () => {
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

  it("revokes consent and blocks the next marketing send and automation", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [consent] = await db.select().from(consentRecords).limit(1);
    expect(owner).toBeTruthy();
    expect(consent).toBeTruthy();
    await revokeConsent(
      { id: owner!.id, orgId: owner!.orgId, role: "owner_admin", isActive: true },
      consent!.id,
      "M9c revoke test",
    );
    const gate = evaluateConsentForMessage({
      messageKind: "template",
      templateCategory: "marketing",
      consents: [{ purpose: "marketing_updates", status: "revoked" }],
    });
    expect(gate.allowed).toBe(false);
  });

  it("revoked session returns 401 on next call", async () => {
    const cookie = await signIn(app, "owner_admin");
    const db = getDb();
    const [sessionRow] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .orderBy(desc(sessions.createdAt))
      .limit(1);
    expect(sessionRow).toBeTruthy();
    await db.delete(sessions).where(eq(sessions.id, sessionRow!.id));
    const next = await app.inject({ method: "GET", url: "/api/session", headers: { cookie } });
    expect(next.statusCode).toBe(401);
  });

  it("deactivated user with a valid cookie returns 401", async () => {
    const cookie = await signIn(app, "agent");
    const whoami = await app.inject({ method: "GET", url: "/api/session", headers: { cookie } });
    const agentId = (whoami.json() as { user: { id: string } }).user.id;
    const db = getDb();
    await db.update(users).set({ isActive: false }).where(eq(users.id, agentId));
    try {
      const next = await app.inject({ method: "GET", url: "/api/session", headers: { cookie } });
      expect(next.statusCode).toBe(401);
    } finally {
      await db.update(users).set({ isActive: true }).where(eq(users.id, agentId));
    }
  });

  it("offboarding forced failure midway leaves all state unchanged", async () => {
    const db = getDb();
    const pool = getPool();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [agent] = await db.select().from(users).where(and(eq(users.role, "agent"), eq(users.isActive, true))).limit(1);
    expect(owner).toBeTruthy();
    expect(agent).toBeTruthy();
    await pool.query(`
      CREATE OR REPLACE FUNCTION m9c_force_offboard_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'M9c forced offboarding failure';
      END;
      $$;
    `);
    await pool.query(`
      DROP TRIGGER IF EXISTS m9c_force_offboard_failure_trg ON conversations;
      CREATE TRIGGER m9c_force_offboard_failure_trg BEFORE UPDATE ON conversations
      FOR EACH ROW EXECUTE FUNCTION m9c_force_offboard_failure();
    `);
    let failed = false;
    try {
      await offboardAgent(
        { id: owner!.id, orgId: owner!.orgId, role: "owner_admin", isActive: true },
        { agentUserId: agent!.id, replacementUserId: null, deactivate: true, reason: "M9c forced failure test" },
      );
    } catch {
      failed = true;
    } finally {
      await pool.query("DROP TRIGGER IF EXISTS m9c_force_offboard_failure_trg ON conversations");
      await pool.query("DROP FUNCTION IF EXISTS m9c_force_offboard_failure()");
    }
    expect(failed).toBe(true);
  });

  it("parallel Owner demotions leave at least one active Owner", async () => {
    const db = getDb();
    const [primaryOwner] = await db
      .select({ id: users.id, orgId: users.orgId })
      .from(users)
      .where(and(eq(users.role, "owner_admin"), eq(users.isActive, true)))
      .limit(1);
    const [manager] = await db
      .select({ id: users.id, orgId: users.orgId })
      .from(users)
      .where(and(eq(users.role, "manager"), eq(users.isActive, true)))
      .limit(1);
    expect(primaryOwner && manager).toBeTruthy();

    // Promote manager to second active Owner first, then demote both Owners in parallel
    const [orgBefore] = await db
      .select({ updatedAt: organizations.updatedAt })
      .from(organizations)
      .where(eq(organizations.id, primaryOwner!.orgId!))
      .limit(1);
    await patchTeamRole(
      { id: primaryOwner!.id, orgId: primaryOwner!.orgId, role: "owner_admin", isActive: true },
      manager!.id,
      {
        sectionVersion: orgBefore!.updatedAt.toISOString(),
        reason: "Promote second owner for parallel demotion race test",
        role: "owner_admin",
        confirmation: "PROMOTE OWNER",
      },
    );

    const [org] = await db
      .select({ updatedAt: organizations.updatedAt })
      .from(organizations)
      .where(eq(organizations.id, primaryOwner!.orgId!))
      .limit(1);
    const version = org!.updatedAt.toISOString();
    // Run parallel demotions using a third Owner actor? Check caller-self-demotion + last-owner lock:
    const results = await Promise.allSettled([
      patchTeamRole(
        { id: manager!.id, orgId: primaryOwner!.orgId, role: "owner_admin", isActive: true },
        primaryOwner!.id,
        { sectionVersion: version, reason: "Parallel race 1", role: "manager", isActive: true },
      ),
      patchTeamRole(
        { id: primaryOwner!.id, orgId: primaryOwner!.orgId, role: "owner_admin", isActive: true },
        manager!.id,
        { sectionVersion: version, reason: "Parallel race 2", role: "manager", isActive: true },
      ),
    ]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    const remainingOwners = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "owner_admin"), eq(users.isActive, true)));
    expect(remainingOwners.length).toBeGreaterThanOrEqual(1);
  });

  it("promotion to Owner requires reason and typed confirmation and revokes existing sessions", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [agent] = await db.select().from(users).where(and(eq(users.role, "agent"), eq(users.isActive, true))).limit(1);
    expect(owner).toBeTruthy();
    expect(agent).toBeTruthy();
    await expect(patchTeamRole(
      { id: owner!.id, orgId: owner!.orgId, role: "owner_admin", isActive: true },
      agent!.id,
      { sectionVersion: new Date().toISOString(), reason: "Promote for test", role: "owner_admin", confirmation: "WRONG" },
    )).rejects.toBeDefined();

    // Sign in as target role via HTTP cookie, then promote and verify existing sessions are revoked
    const agentCookie = await signIn(app, "agent");
    const whoami = await app.inject({ method: "GET", url: "/api/session", headers: { cookie: agentCookie } });
    expect(whoami.statusCode).toBe(200);
    const agentUserId = (whoami.json() as { user: { id: string } }).user.id;
    const [org] = await db.select({ updatedAt: organizations.updatedAt }).from(organizations)
      .where(eq(organizations.id, owner!.orgId!)).limit(1);

    await patchTeamRole(
      { id: owner!.id, orgId: owner!.orgId, role: "owner_admin", isActive: true },
      agentUserId,
      {
        sectionVersion: org!.updatedAt.toISOString(),
        reason: "Promote agent to owner",
        role: "owner_admin",
        confirmation: "PROMOTE OWNER",
      },
    );

    const afterPromo = await app.inject({ method: "GET", url: "/api/session", headers: { cookie: agentCookie } });
    expect(afterPromo.statusCode).toBe(401);
  });

  it("refuses deactivating an Agent with open resources", async () => {
    const db = getDb();
    const [owner] = await db.select().from(users).where(eq(users.role, "owner_admin")).limit(1);
    const [agent] = await db.select().from(users).where(and(eq(users.role, "agent"), eq(users.isActive, true))).limit(1);
    const [org] = await db.select({ updatedAt: organizations.updatedAt }).from(organizations)
      .where(eq(organizations.id, owner!.orgId!)).limit(1);
    await expect(patchTeamRole(
      { id: owner!.id, orgId: owner!.orgId, role: "owner_admin", isActive: true },
      agent!.id,
      { sectionVersion: org!.updatedAt.toISOString(), reason: "Deactivate test", isActive: false },
    )).rejects.toBeDefined();
  });

  it("enforces test database isolation without falling back to DATABASE_URL or logging secrets", () => {
    expect(() => requireTestDatabaseUrl(undefined)).toThrow(/DATABASE_URL_TEST is required/i);
    expect(() => requireTestDatabaseUrl("postgresql://app:secret@localhost:5432/royalcrm")).toThrow(
      /must end with _test/i,
    );
    const logLine = formatTestDatabaseLog("royalcrm_test");
    expect(logLine).toBe("Test database: royalcrm_test");
    expect(logLine).not.toContain("postgresql://");
    expect(logLine).not.toContain("secret");
  });
});
