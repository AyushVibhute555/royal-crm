import { describe, expect, it } from "vitest";
import { computeIndicativeEmi } from "../emi";

describe("computeIndicativeEmi", () => {
  it("computes realistic monthly EMI for standard plot financing", () => {
    const res = computeIndicativeEmi({
      priceInr: 5_000_000,
      downPaymentPercent: 20,
      annualRatePct: 8.75,
      tenureYears: 15,
    });
    expect(res.downPaymentInr).toBe(1_000_000);
    expect(res.principalInr).toBe(4_000_000);
    expect(res.months).toBe(180);
    expect(res.monthlyEmiInr).toBeGreaterThan(39_900);
    expect(res.monthlyEmiInr).toBeLessThan(40_100);
    expect(res.totalInterestInr).toBeGreaterThan(0);
  });

  it("handles 0% interest rate without dividing by zero", () => {
    const res = computeIndicativeEmi({
      priceInr: 2_400_000,
      downPaymentPercent: 0,
      annualRatePct: 0,
      tenureYears: 2,
    });
    expect(res.principalInr).toBe(2_400_000);
    expect(res.monthlyEmiInr).toBe(100_000);
    expect(res.totalInterestInr).toBe(0);
  });

  it("handles 100% / clamped down payment cleanly", () => {
    const res = computeIndicativeEmi({
      priceInr: 1_000_000,
      downPaymentPercent: 100,
      annualRatePct: 9,
      tenureYears: 10,
    });
    expect(res.downPaymentInr).toBe(950_000);
    expect(res.principalInr).toBe(50_000);
    expect(res.monthlyEmiInr).toBeGreaterThan(0);
  });
});
