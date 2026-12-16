import { afterAll, describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { closePool } from "../src/db/client.js";
import { runDemoSeed } from "../src/db/seed/index.js";
import { resetAndReseedDemoData } from "../src/db/seed/reset.js";
import { resolveSeedAnchor } from "../src/db/seed/rng.js";

describe("Dynamic SEED_ANCHOR, Idempotent Seed, and DEMO_MODE TRUNCATE Reset", () => {
  afterAll(async () => {
    await closePool();
  });

  it("defaults SEED_ANCHOR to runtime date and honors SEED_ANCHOR_DATE override when provided", () => {
    const before = Date.now();
    const defaultEnv = parseEnv({
      DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
      BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
      DEMO_MODE: "true",
      DEMO_PASSWORD: "DemoPassword123!",
    });
    const resolvedNow = resolveSeedAnchor(defaultEnv);
    const after = Date.now();
    expect(resolvedNow.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(resolvedNow.getTime()).toBeLessThanOrEqual(after + 1000);

    const fixedEnv = parseEnv({
      DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
      BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
      DEMO_MODE: "true",
      DEMO_PASSWORD: "DemoPassword123!",
      SEED_ANCHOR_DATE: "2026-12-15T10:00:00.000Z",
    });
    expect(resolveSeedAnchor(fixedEnv).toISOString()).toBe(
      "2026-12-15T10:00:00.000Z",
    );
  });

  it("resets append-only tables cleanly via TRUNCATE under DEMO_MODE and returns identical counts across reseeds", async () => {
    const resetSummary = await resetAndReseedDemoData();
    const repeatSummary = await runDemoSeed();

    expect(resetSummary.users).toBe(9);
    expect(resetSummary.projects).toBe(4);
    expect(resetSummary.plots).toBe(458);
    expect(resetSummary.parcels).toBe(24);
    expect(resetSummary.activeHolds).toBe(11);
    expect(resetSummary.leads).toBe(480);
    expect(resetSummary.bookings).toBe(19);
    expect(resetSummary.installments).toBeGreaterThanOrEqual(45);
    expect(resetSummary.payments).toBeGreaterThanOrEqual(25);
    expect(resetSummary.conversations).toBe(40);
    expect(resetSummary.events).toBe(8);
    expect(resetSummary.visits).toBe(70);

    expect(repeatSummary.bookings).toBe(resetSummary.bookings);
    expect(repeatSummary.installments).toBe(resetSummary.installments);
    expect(repeatSummary.payments).toBe(resetSummary.payments);
    expect(repeatSummary.leads).toBe(resetSummary.leads);
    expect(repeatSummary.plots).toBe(resetSummary.plots);
    expect(repeatSummary.parcels).toBe(resetSummary.parcels);
    expect(repeatSummary.activeHolds).toBe(resetSummary.activeHolds);
  }, 30_000);
});
