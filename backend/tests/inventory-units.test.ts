import { describe, expect, it } from "vitest";
import {
  computePlotTotalInr,
  convertFromSqft,
  formatAcresAndGuntas,
  formatAreaInUnit,
  formatInr,
  formatInrCompact,
} from "../src/modules/inventory/units-money.js";

describe("Inventory units and integer money helpers", () => {
  it("converts canonical sq ft accurately across all 6 units", () => {
    expect(convertFromSqft(43_560, "acre")).toBe(1);
    expect(convertFromSqft(1_089, "gunta")).toBe(1);
    expect(convertFromSqft(4_356, "cent")).toBe(10);
    expect(convertFromSqft(1_200, "sqyd")).toBe(133.33);
    expect(convertFromSqft(1_076.39, "sqm")).toBe(100);
    expect(convertFromSqft(1_200, "sqft")).toBe(1200);

    expect(formatAreaInUnit(1_200, "sqft")).toBe("1,200 sq ft");
    expect(formatAcresAndGuntas(43_560)).toBe("1 acre");
    expect(formatAcresAndGuntas(65_340)).toBe("1 ac 20 guntas");
    expect(formatAcresAndGuntas(2_178)).toBe("2 guntas");
  });

  it("computes integer INR with standard rounding and formats in en-IN lakh/crore", () => {
    expect(computePlotTotalInr(1_200, 4_250)).toBe(5_100_000);
    expect(computePlotTotalInr(435.6, 1_001)).toBe(436_036);
    expect(Number.isInteger(computePlotTotalInr(435.6, 1_001))).toBe(true);
    // Supports values well above 32-bit signed integer max (~214 Cr)
    expect(computePlotTotalInr(435_600, 10_000)).toBe(4_356_000_000);

    expect(formatInr(5_100_000)).toBe("₹51,00,000");
    expect(formatInrCompact(5_100_000)).toBe("₹51.00 L");
    expect(formatInrCompact(16_000_000)).toBe("₹1.60 Cr");
  });
});
