import { describe, expect, it } from "vitest";
import {
  SCORE_METHODOLOGY_LABEL,
  computeRuleBasedLeadScore,
} from "../src/modules/leads/scoring.js";

describe("computeRuleBasedLeadScore", () => {
  const baseDate = new Date("2026-12-01T10:00:00.000Z");

  it("scores high-intent referral/NRI/booked leads as hot with Phase 2 label", () => {
    const res = computeRuleBasedLeadScore({
      source: "referral",
      stage: "visited",
      budgetMaxInr: 9_000_000,
      tags: ["corner-plot"],
      buyerType: "nri",
      createdAt: baseDate,
      firstResponseAt: new Date("2026-12-01T10:08:00.000Z"),
    });

    expect(res.band).toBe("hot");
    expect(res.score).toBeGreaterThanOrEqual(70);
    expect(res.score).toBeLessThanOrEqual(100);
    expect(res.reasons.length).toBeGreaterThan(0);
    expect(res.reasons.length).toBeLessThanOrEqual(4);
    expect(res.label).toBe(SCORE_METHODOLOGY_LABEL);
    expect(res.label).toBe("Rule-based. AI scoring arrives in Phase 2.");
  });

  it("scores mid-funnel leads as warm", () => {
    const res = computeRuleBasedLeadScore({
      source: "google",
      stage: "qualified",
      budgetMaxInr: 4_500_000,
      createdAt: baseDate,
    });

    expect(res.band).toBe("warm");
    expect(res.score).toBeGreaterThanOrEqual(45);
    expect(res.score).toBeLessThan(70);
  });

  it("caps lost leads as cold", () => {
    const res = computeRuleBasedLeadScore({
      source: "referral",
      stage: "lost",
      budgetMaxInr: 12_000_000,
      tags: ["corner"],
      createdAt: baseDate,
      firstResponseAt: new Date("2026-12-01T10:05:00.000Z"),
    });

    expect(res.band).toBe("cold");
    expect(res.score).toBeLessThanOrEqual(32);
    expect(res.reasons).toContain("Marked lost");
  });
});
