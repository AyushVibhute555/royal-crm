import { describe, expect, it } from "vitest";
import {
  computeScaledDelayMs,
  DEFAULT_WORKING_HOURS_IST,
  evaluateRuleConditions,
  extractIntentKeywordMatches,
  matchesWorkingHoursIst,
  pickAdvisorCandidate,
  type AdvisorCandidate,
} from "../src/automation/index.js";

describe("M6 Unit: Automation Engine Conditions, Time Scale, Intent & Assignment", () => {
  it("evaluates Asia/Kolkata working hours accurately across weekdays and Sunday", () => {
    // 2026-12-14 is Monday. 10:00 IST = 04:30 UTC
    const mon10amIst = new Date("2026-12-14T04:30:00.000Z");
    expect(matchesWorkingHoursIst(mon10amIst, DEFAULT_WORKING_HOURS_IST).matched).toBe(true);

    // 09:15 IST = 03:45 UTC (before 09:30 start)
    const mon915amIst = new Date("2026-12-14T03:45:00.000Z");
    expect(matchesWorkingHoursIst(mon915amIst, DEFAULT_WORKING_HOURS_IST).matched).toBe(false);

    // 19:05 IST = 13:35 UTC (after 19:00 end)
    const mon705pmIst = new Date("2026-12-14T13:35:00.000Z");
    expect(matchesWorkingHoursIst(mon705pmIst, DEFAULT_WORKING_HOURS_IST).matched).toBe(false);

    // 2026-12-13 is Sunday. 12:00 IST = 06:30 UTC (Sunday excluded in Mon-Sat)
    const sunNoonIst = new Date("2026-12-13T06:30:00.000Z");
    expect(matchesWorkingHoursIst(sunNoonIst, DEFAULT_WORKING_HOURS_IST).matched).toBe(false);
  });

  it("matches intent keywords case-insensitively without AI", () => {
    const kws = ["price", "visit", "loan", "NRI", "corner"];
    expect(
      extractIntentKeywordMatches("Do you have East CORNER plots and NRI loan options?", kws),
    ).toEqual(["loan", "NRI", "corner"]);
    expect(extractIntentKeywordMatches("Just saying hello", kws)).toEqual([]);
    expect(extractIntentKeywordMatches(null, kws)).toEqual([]);
  });

  it("scales delays using DEMO_TIME_SCALE only when DEMO_MODE=true", () => {
    const oneHourMs = 60 * 60 * 1000;
    expect(
      computeScaledDelayMs(oneHourMs, { demoMode: false, timeScale: 60 }),
    ).toBe(oneHourMs);
    expect(
      computeScaledDelayMs(oneHourMs, { demoMode: true, timeScale: 60 }),
    ).toBe(60_000);
    expect(
      computeScaledDelayMs(10_000, { demoMode: true, timeScale: 60, minMs: 1_000 }),
    ).toBe(1_000);
  });

  it("evaluates compound lead, message, and unassigned conditions cleanly", () => {
    const res = evaluateRuleConditions({
      conditions: {
        source: "meta",
        preferredLanguage: "kn",
        budgetMinInr: 4_000_000,
        unassignedOnly: true,
        tagsAny: ["NRI", "Hot"],
      },
      lead: {
        source: "meta",
        projectId: null,
        preferredLanguage: "kn",
        locality: "Devanahalli",
        budgetMinInr: 4_500_000,
        budgetMaxInr: 5_500_000,
        stage: "new",
        tags: ["Hot"],
        ownerId: null,
      },
    });
    expect(res.matched).toBe(true);

    const mismatch = evaluateRuleConditions({
      conditions: { unassignedOnly: true },
      lead: {
        source: "meta",
        projectId: null,
        preferredLanguage: "en",
        locality: null,
        budgetMinInr: null,
        budgetMaxInr: null,
        stage: "new",
        tags: [],
        ownerId: "agent-1",
      },
    });
    expect(mismatch.matched).toBe(false);
  });

  it("picks advisors deterministically across round_robin, language, project, and least_loaded", () => {
    const candidates: AdvisorCandidate[] = [
      {
        id: "a1",
        name: "Anil",
        email: "a1@demo",
        activeLeadCount: 14,
        languages: ["en", "hi"],
        projectIds: ["proj-1"],
      },
      {
        id: "a2",
        name: "Bhavana",
        email: "a2@demo",
        activeLeadCount: 6,
        languages: ["en", "kn"],
        projectIds: ["proj-2"],
      },
      {
        id: "a3",
        name: "Chetan",
        email: "a3@demo",
        activeLeadCount: 9,
        languages: ["en", "kn"],
        projectIds: ["proj-2"],
      },
    ];

    const rr0 = pickAdvisorCandidate({
      candidates,
      lead: { preferredLanguage: "en", projectId: null },
      strategy: "round_robin",
      roundRobinCursor: 0,
    });
    expect(rr0.advisor?.id).toBe("a1");
    expect(rr0.nextCursor).toBe(1);

    const rr1 = pickAdvisorCandidate({
      candidates,
      lead: { preferredLanguage: "en", projectId: null },
      strategy: "round_robin",
      roundRobinCursor: rr0.nextCursor,
    });
    expect(rr1.advisor?.id).toBe("a2");

    const byLang = pickAdvisorCandidate({
      candidates,
      lead: { preferredLanguage: "kn", projectId: null },
      strategy: "by_language_and_round_robin",
      roundRobinCursor: 0,
    });
    expect(["a2", "a3"]).toContain(byLang.advisor?.id);

    const byProj = pickAdvisorCandidate({
      candidates,
      lead: { preferredLanguage: "en", projectId: "proj-1" },
      strategy: "by_project",
      roundRobinCursor: 0,
    });
    expect(byProj.advisor?.id).toBe("a1");

    const least = pickAdvisorCandidate({
      candidates,
      lead: { preferredLanguage: "en", projectId: null },
      strategy: "least_loaded",
      roundRobinCursor: 0,
    });
    expect(least.advisor?.id).toBe("a2");
  });
});
