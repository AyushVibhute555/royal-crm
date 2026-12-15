import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { closePool } from "../src/db/client.js";

describe("Fastify API security, OpenAPI, and unauthenticated guard", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("serves /api/health, /api/config, and /api/openapi.json", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({
      status: "ok",
      service: "royal-infra-crm-backend",
    });
    expect(health.headers["x-request-id"]).toBeTruthy();

    const cfg = await app.inject({ method: "GET", url: "/api/config" });
    expect(cfg.statusCode).toBe(200);
    expect(cfg.json()).toHaveProperty("demoMode");
    expect(cfg.json()).not.toHaveProperty("BETTER_AUTH_SECRET");

    const openapi = await app.inject({
      method: "GET",
      url: "/api/openapi.json",
    });
    expect(openapi.statusCode).toBe(200);
    const doc = openapi.json();
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.paths).toHaveProperty("/api/leads");
    expect(doc.paths).toHaveProperty("/api/audit-logs");
    expect(doc.paths).toHaveProperty("/api/dashboard/overview");
  });

  it("returns 401 for unauthenticated calls to protected APIs", async () => {
    const leads = await app.inject({ method: "GET", url: "/api/leads" });
    expect(leads.statusCode).toBe(401);
    expect(leads.json().error.code).toBe("UNAUTHORIZED");

    const session = await app.inject({ method: "GET", url: "/api/session" });
    expect(session.statusCode).toBe(401);
  });

  it("rejects requests from foreign origins with 403", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/config",
      headers: {
        origin: "https://evil-attacker.example",
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("FORBIDDEN_ORIGIN");
  });
});
