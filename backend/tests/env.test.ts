import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

describe("parseEnv", () => {
  const baseEnv = {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
    BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
    PUBLIC_FORM_SECRET: "a-very-secure-public-form-secret-16-plus",
  };

  it("applies M0/M1.5 defaults including Meta Graph API v27.0, port 4000, and TRUSTED_PROXY_HOPS=0", () => {
    const parsed = parseEnv(baseEnv);

    expect(parsed.PORT).toBe(4000);
    expect(parsed.FRONTEND_URL).toBe("http://localhost:3000");
    expect(parsed.META_GRAPH_VERSION).toBe("v27.0");
    expect(parsed.WHATSAPP_MODE).toBe("simulated");
    expect(parsed.META_CAPI_MODE).toBe("simulated");
    expect(parsed.DEMO_MODE).toBe(false);
    expect(parsed.DEMO_TIME_SCALE).toBe(1);
    expect(parsed.TRUSTED_PROXY_HOPS).toBe(0);
    expect(parsed.APP_URL).toBe("http://localhost:4000");
  });

  it("parses boolean and numeric flags accurately and validates WHATSAPP_MODE=live credentials", () => {
    const parsed = parseEnv({
      ...baseEnv,
      DEMO_MODE: "true",
      DEMO_TIME_SCALE: "60",
      TRUSTED_PROXY_HOPS: "1",
      WHATSAPP_MODE: "live",
      WHATSAPP_PHONE_NUMBER_ID: "123456789012345",
      WHATSAPP_ACCESS_TOKEN: "wa-test-access-token-16plus-chars",
      WHATSAPP_VERIFY_TOKEN: "wa-verify-token-8",
      META_APP_SECRET: "meta-app-secret-16plus-chars",
    });

    expect(parsed.DEMO_MODE).toBe(true);
    expect(parsed.DEMO_TIME_SCALE).toBe(60);
    expect(parsed.TRUSTED_PROXY_HOPS).toBe(1);
    expect(parsed.WHATSAPP_MODE).toBe("live");

    expect(() =>
      parseEnv({
        ...baseEnv,
        WHATSAPP_MODE: "live",
      }),
    ).toThrow(/WHATSAPP_MODE=live requires/);
  });

  it("fails startup when DATABASE_URL, BETTER_AUTH_SECRET, or PUBLIC_FORM_SECRET is missing or invalid", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "",
        BETTER_AUTH_SECRET: "short",
        PUBLIC_FORM_SECRET: "a-very-secure-public-form-secret-16-plus",
      }),
    ).toThrow(/Invalid environment configuration/);

    expect(() =>
      parseEnv({
        DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
        BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
      }),
    ).toThrow(/PUBLIC_FORM_SECRET/);

    expect(() =>
      parseEnv({
        ...baseEnv,
        NODE_ENV: "production",
        WEBHOOKS_ENABLED: "true",
      }),
    ).toThrow(/META_APP_SECRET/);

    expect(() =>
      parseEnv({
        ...baseEnv,
        META_CAPI_MODE: "live",
      }),
    ).toThrow(/META_CAPI_MODE=live is refused/);
  });
});
