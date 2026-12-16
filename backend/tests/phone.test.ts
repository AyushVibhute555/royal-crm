import { describe, expect, it } from "vitest";
import { normalizePhoneE164 } from "../src/modules/leads/phone.js";

describe("normalizePhoneE164", () => {
  it("normalizes 10-digit Indian mobile numbers to +91 E.164", () => {
    expect(normalizePhoneE164("9845012345")).toBe("+919845012345");
    expect(normalizePhoneE164("98450 12345")).toBe("+919845012345");
    expect(normalizePhoneE164("63600-98765")).toBe("+916360098765");
  });

  it("handles leading 0 and 91 prefixes for Indian numbers", () => {
    expect(normalizePhoneE164("09845012345")).toBe("+919845012345");
    expect(normalizePhoneE164("919845012345")).toBe("+919845012345");
    expect(normalizePhoneE164("+91 98450 12345")).toBe("+919845012345");
  });

  it("preserves valid international numbers with + prefix", () => {
    expect(normalizePhoneE164("+971501234567")).toBe("+971501234567");
    expect(normalizePhoneE164("+1 415 555 2671")).toBe("+14155552671");
  });

  it("returns null for empty or invalid numbers", () => {
    expect(normalizePhoneE164(null)).toBeNull();
    expect(normalizePhoneE164("")).toBeNull();
    expect(normalizePhoneE164("12345")).toBeNull();
    expect(normalizePhoneE164("1234567890")).toBeNull();
  });
});
