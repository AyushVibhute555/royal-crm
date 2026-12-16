import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { assertSeedAllowed } from "../src/db/seed/index.js";
import { DEMO_PROJECT_DEFINITIONS } from "../src/db/seed/projects.js";
import { createRng, deterministicUuid } from "../src/db/seed/rng.js";
import { DEMO_USERS } from "../src/db/seed/users.js";

describe("demo seed guards and determinism", () => {
  it("refuses to run when DEMO_MODE is false", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
      BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
      PUBLIC_FORM_SECRET: "test-public-form-secret-at-least-16-chars",
      WEBHOOKS_ENABLED: "false",
      DEMO_MODE: "false",
      DEMO_PASSWORD: "DemoPassword123!",
    });

    expect(() => assertSeedAllowed(env)).toThrow(/DEMO_MODE must be set to true/);
  });

  it("refuses to run when DEMO_PASSWORD is missing or too short", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
      BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
      PUBLIC_FORM_SECRET: "test-public-form-secret-at-least-16-chars",
      WEBHOOKS_ENABLED: "false",
      DEMO_MODE: "true",
      DEMO_PASSWORD: "short",
    });

    expect(() => assertSeedAllowed(env)).toThrow(/DEMO_PASSWORD/);
  });

  it("produces deterministic RNG sequences and UUIDs", () => {
    const a = createRng(20261215);
    const b = createRng(20261215);
    const seqA = Array.from({ length: 10 }, () => a.int(1, 1000));
    const seqB = Array.from({ length: 10 }, () => b.int(1, 1000));

    expect(seqA).toEqual(seqB);
    expect(deterministicUuid("lead:1")).toBe(deterministicUuid("lead:1"));
    expect(deterministicUuid("lead:1")).not.toBe(deterministicUuid("lead:2"));
  });

  it("defines the 4 sample projects and 9 role-matched users", () => {
    expect(DEMO_PROJECT_DEFINITIONS).toHaveLength(4);
    expect(DEMO_USERS).toHaveLength(9);
    const agents = DEMO_USERS.filter((u) => u.role === "agent");
    expect(agents).toHaveLength(6);
  });
});
