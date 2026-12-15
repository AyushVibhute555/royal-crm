import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

describe("parseEnv", () => {
  const baseEnv = {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
    BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
  };

  it("applies M0/M1.5 defaults including Meta Graph API v27.0 and port 4000", () => {
    const parsed = parseEnv(baseEnv);

    expect(parsed.PORT).toBe(4000);
    expect(parsed.FRONTEND_URL).toBe("http://localhost:3000");
    expect(parsed.META_GRAPH_VERSION).toBe("v27.0");
    expect(parsed.WHATSAPP_MODE).toBe("simulated");
    expect(parsed.META_CAPI_MODE).toBe("simulated");
    expect(parsed.DEMO_MODE).toBe(false);
    expect(parsed.DEMO_TIME_SCALE).toBe(1);
    expect(parsed.APP_URL).toBe("http://localhost:4000");
  });

  it("parses boolean and numeric flags accurately", () => {
    const parsed = parseEnv({
      ...baseEnv,
      DEMO_MODE: "true",
      DEMO_TIME_SCALE: "60",
      WHATSAPP_MODE: "live",
    });

    expect(parsed.DEMO_MODE).toBe(true);
    expect(parsed.DEMO_TIME_SCALE).toBe(60);
    expect(parsed.WHATSAPP_MODE).toBe("live");
  });

  it("throws when DATABASE_URL or BETTER_AUTH_SECRET is invalid", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "",
        BETTER_AUTH_SECRET: "short",
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
