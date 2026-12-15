import { describe, expect, it } from "vitest";
import { formatINR, formatIndianCompact, formatNumberIN } from "@/lib/format";

describe("Indian number & currency formatting", () => {
  it("formats numbers using en-IN grouping", () => {
    expect(formatNumberIN(1234567)).toBe("12,34,567");
  });

  it("formats INR values cleanly", () => {
    expect(formatINR(4500000)).toBe("₹45,00,000");
  });

  it("formats lakhs and crores compactly", () => {
    expect(formatIndianCompact(4500000)).toBe("₹45.00 L");
    expect(formatIndianCompact(12500000)).toBe("₹1.25 Cr");
  });
});
