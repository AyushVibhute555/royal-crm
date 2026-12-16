import { describe, expect, it, vi } from "vitest";
import {
  assertEnquiryReplyConsent,
  assertOutboundMarketingConsent,
  canReplyToEnquiry,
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

describe("Consent gating (purpose + status) & CSV export 5,000-row cap", () => {
  it("requires BOTH purpose=marketing_updates AND status=granted for outbound marketing", () => {
    expect(canSendOutboundMarketing("granted", "marketing_updates")).toBe(true);
    expect(canSendOutboundMarketing("granted", "enquiry_contact")).toBe(false);
    expect(canSendOutboundMarketing("legacy_unverified", "marketing_updates")).toBe(false);
    expect(canSendOutboundMarketing("revoked", "marketing_updates")).toBe(false);
    expect(canSendOutboundMarketing("missing", "marketing_updates")).toBe(false);
    expect(canSendOutboundMarketing(null)).toBe(false);

    expect(() =>
      assertOutboundMarketingConsent(
        { status: "granted", purpose: "marketing_updates" },
        "WhatsApp marketing template",
      ),
    ).not.toThrow();

    expect(() =>
      assertOutboundMarketingConsent(
        { status: "granted", purpose: "enquiry_contact" },
        "WhatsApp marketing template",
      ),
    ).toThrowError(AuthorizationError);

    expect(() =>
      assertOutboundMarketingConsent(
        { status: "legacy_unverified", purpose: "marketing_updates" },
        "WhatsApp marketing template",
      ),
    ).toThrowError(/requires status="granted" and purpose="marketing_updates"/i);
  });

  it("allows replying to a buyer's own enquiry with only granted enquiry_contact consent", () => {
    expect(canReplyToEnquiry("granted", "enquiry_contact")).toBe(true);
    expect(canReplyToEnquiry("granted", "marketing_updates")).toBe(true);
    expect(canReplyToEnquiry("legacy_unverified", "enquiry_contact")).toBe(false);
    expect(canReplyToEnquiry("revoked", "enquiry_contact")).toBe(false);
    expect(canReplyToEnquiry("missing", "enquiry_contact")).toBe(false);

    expect(() =>
      assertEnquiryReplyConsent(
        { status: "granted", purpose: "enquiry_contact" },
        "enquiry reply",
      ),
    ).not.toThrow();

    expect(() =>
      assertEnquiryReplyConsent(
        { status: "legacy_unverified", purpose: "enquiry_contact" },
        "enquiry reply",
      ),
    ).toThrowError(AuthorizationError);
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
