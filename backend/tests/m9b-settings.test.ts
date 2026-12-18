import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { closePool } from "../src/db/client.js";
import { resetTestDatabase } from "../src/db/test-db.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const values = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return values.map((entry) => entry.split(";")[0]).filter(Boolean).join("; ");
}

async function signIn(app: FastifyInstance, role: "owner_admin" | "manager" | "agent" | "marketing") {
  const response = await app.inject({
    method: "POST",
    url: "/api/demo/role-switch",
    payload: { role },
  });
  expect(response.statusCode).toBe(200);
  return extractCookie(response.headers["set-cookie"]);
}

describe("M9b Settings workspace RBAC", () => {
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

  it("allows Owner and Manager to read settings and blocks Agent and Marketing", async () => {
    for (const role of ["owner_admin", "manager"] as const) {
      const cookie = await signIn(app, role);
      const response = await app.inject({ method: "GET", url: "/api/settings", headers: { cookie } });
      expect(response.statusCode).toBe(200);
    }
    for (const role of ["agent", "marketing"] as const) {
      const cookie = await signIn(app, role);
      const response = await app.inject({ method: "GET", url: "/api/settings", headers: { cookie } });
      expect(response.statusCode).toBe(403);
    }
  });

  it("keeps read-only pipeline and inventory views accessible only to Owner and Manager", async () => {
    for (const role of ["owner_admin", "manager"] as const) {
      const cookie = await signIn(app, role);
      expect((await app.inject({ method: "GET", url: "/api/settings/pipeline", headers: { cookie } })).statusCode).toBe(200);
      expect((await app.inject({ method: "GET", url: "/api/settings/inventory-booking", headers: { cookie } })).statusCode).toBe(200);
    }
  });

  it("rejects stale writes and foreign Origin mutations", async () => {
    const ownerCookie = await signIn(app, "owner_admin");
    const stale = await app.inject({
      method: "PATCH",
      url: "/api/settings/public-branding",
      headers: { cookie: ownerCookie },
      payload: {
        sectionVersion: "2000-01-01T00:00:00.000Z",
        reason: "Stale write test",
        companyName: "Stale Name",
      },
    });
    expect(stale.statusCode).toBe(409);

    const foreign = await app.inject({
      method: "PATCH",
      url: "/api/settings/public-branding",
      headers: { cookie: ownerCookie, origin: "https://evil.example" },
      payload: {
        sectionVersion: "2000-01-01T00:00:00.000Z",
        reason: "Foreign origin test",
        companyName: "Foreign Name",
      },
    });
    expect(foreign.statusCode).toBe(403);
  });

  it("keeps team role updates Owner-only", async () => {
    const managerCookie = await signIn(app, "manager");
    const response = await app.inject({
      method: "PATCH",
      url: "/api/settings/team-roles/unknown-user",
      headers: { cookie: managerCookie },
      payload: {
        sectionVersion: "2000-01-01T00:00:00.000Z",
        reason: "Test",
        role: "agent",
      },
    });
    expect(response.statusCode).toBe(403);
  });
});
