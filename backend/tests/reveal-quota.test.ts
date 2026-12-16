import { describe, expect, it, vi } from "vitest";
import { AuthorizationError } from "../src/middleware/authz.js";

vi.mock("../src/modules/leads/repository.js", async () => {
  const actual = await vi.importActual<
    typeof import("../src/modules/leads/repository.js")
  >("../src/modules/leads/repository.js");
  return {
    ...actual,
    findLeadDetailById: vi.fn(async () => ({
      lead: {
        id: "lead-1",
        ownerId: "agent-1",
        fullName: "Demo Buyer",
      },
      contact: {
        id: "contact-1",
        primaryPhoneE164: "+919845000001",
        email: "demo.buyer@example.invalid",
      },
      events: [],
      tasks: [],
      interestedPlots: [],
      ownerName: "Agent",
      projectName: null,
      campaignName: null,
      creativeName: null,
      landingPageSlug: null,
    })),
    getRevealQuotaStatus: vi.fn(async () => ({
      usedToday: 25,
      dailyLimit: 25,
      remainingToday: 0,
    })),
  };
});

describe("revealLeadContactService daily limit", () => {
  it("blocks reveal attempts with HTTP 429 once 25/day quota is reached", async () => {
    const { revealLeadContactService } = await import(
      "../src/modules/leads/service.js"
    );

    await expect(
      revealLeadContactService(
        {
          id: "agent-1",
          orgId: "org-1",
          role: "agent",
          isActive: true,
        },
        "lead-1",
        "Check limit",
        null,
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      message: "Daily contact reveal limit (25/day) reached",
    } satisfies Partial<AuthorizationError>);
  });
});
