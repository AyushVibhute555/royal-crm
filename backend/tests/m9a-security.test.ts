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
  const cookie = extractCookie(response.headers["set-cookie"]);
  return cookie;
}

describe("M9a Security Centre RBAC", () => {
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

  it("allows Owner and Manager to read security overview", async () => {
    for (const role of ["owner_admin", "manager"] as const) {
      const cookie = await signIn(app, role);
      const response = await app.inject({
        method: "GET",
        url: "/api/security/overview",
        headers: { cookie },
      });
      expect(response.statusCode).toBe(200);
    }
  });

  it("blocks Agent and Marketing from Security Centre APIs", async () => {
    for (const role of ["agent", "marketing"] as const) {
      const cookie = await signIn(app, role);
      for (const url of [
        "/api/security/overview",
        "/api/security/consent-ledger",
        "/api/security/alerts",
        "/api/security/data-requests",
      ]) {
        const response = await app.inject({
          method: "GET",
          url,
          headers: { cookie },
        });
        expect(response.statusCode).toBe(403);
      }
    }
  });

  it("keeps sessions and policy owner-only", async () => {
    for (const role of ["manager", "agent", "marketing"] as const) {
      const cookie = await signIn(app, role);
      const sessionsResponse = await app.inject({
        method: "GET",
        url: "/api/security/sessions",
        headers: { cookie },
      });
      expect(sessionsResponse.statusCode).toBe(403);

      const policyResponse = await app.inject({
        method: "PATCH",
        url: "/api/security/policy",
        headers: { cookie },
        payload: { dailyRevealLimit: 25 },
      });
      expect(policyResponse.statusCode).toBe(403);
    }
  });
});
