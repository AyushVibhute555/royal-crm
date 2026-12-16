import { describe, expect, it, vi } from "vitest";
import {
  assertOutboundMarketingConsent,
  canSendOutboundMarketing,
} from "../src/modules/governance/consent.js";
import { AuthorizationError } from "../src/middleware/authz.js";

vi.mock("../src/modules/leads/repository.js", async () => {
  const actual = await vi.importActual<
    typeof import("../src/modules/leads/repository.js")
  >("../src/modules/leads/repository.js");
  return {
    ...actual,
    findLeadsPaginated: vi.fn(async () => ({
      total: 5001,
      rows: [],
    })),
  };
});

describe("Consent gating & CSV export 5,000-row cap", () => {
  it("allows outbound marketing strictly when consent status is granted", () => {
    expect(canSendOutboundMarketing("granted")).toBe(true);
    expect(canSendOutboundMarketing("legacy_unverified")).toBe(false);
    expect(canSendOutboundMarketing("revoked")).toBe(false);
    expect(canSendOutboundMarketing("missing")).toBe(false);
    expect(canSendOutboundMarketing(null)).toBe(false);

    expect(() =>
      assertOutboundMarketingConsent("granted", "WhatsApp template"),
    ).not.toThrow();

    expect(() =>
      assertOutboundMarketingConsent("legacy_unverified", "WhatsApp template"),
    ).toThrowError(AuthorizationError);
    expect(() =>
      assertOutboundMarketingConsent("revoked", "campaign broadcast"),
    ).toThrowError(/requires "granted"/i);
  });

  it("refuses CSV export when matching leads exceed 5,000 rows", async () => {
    const { exportLeadsCsvService } = await import(
      "../src/modules/leads/csv-service.js"
    );

    await expect(
      exportLeadsCsvService(
        {
          id: "owner-1",
          orgId: "org-1",
          role: "owner_admin",
          isActive: true,
        },
        null,
        {
          reason: "Large export test",
          includeUnmasked: false,
          filters: {},
        },
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/5,000 rows/i),
    } satisfies Partial<AuthorizationError>);
  });
});
