import { describe, expect, it } from "vitest";
import {
  AuthorizationError,
  assertRole,
  canAccessRoute,
  canExportAggregatedReports,
  canExportLeadCsv,
  getLeadOwnerFilter,
  getRolePermissions,
} from "../src/middleware/authz.js";
import { maskEmail, maskPhone } from "../src/modules/leads/masking.js";
import {
  serializeLeadForRole,
  type RawLeadRecord,
} from "../src/modules/leads/serializers.js";

const sampleLead: RawLeadRecord = {
  id: "lead-1",
  fullName: "Ramesh Gowda",
  stage: "qualified",
  status: "active",
  source: "meta",
  locality: "Yelahanka",
  preferredLanguage: "kn",
  buyerType: "end_user",
  score: 78,
  scoreBand: "hot",
  ownerId: "agent-1",
  projectId: "proj-1",
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  contact: {
    id: "contact-1",
    fullName: "Ramesh Gowda",
    primaryPhoneE164: "+919845012210",
    email: "ramesh.gowda@example.invalid",
    city: "Bengaluru",
    locality: "Yelahanka",
    preferredLanguage: "kn",
  },
};

describe("masking helpers", () => {
  it("masks Indian phone numbers leaving first 2 and last 3 digits", () => {
    expect(maskPhone("+919845012210")).toBe("98•••••210");
    expect(maskPhone("9845012210")).toBe("98•••••210");
    expect(maskPhone(null)).toBeNull();
  });

  it("masks emails leaving first character and domain", () => {
    expect(maskEmail("ramesh.gowda@example.invalid")).toBe(
      "r•••••@example.invalid",
    );
    expect(maskEmail(null)).toBeNull();
  });
});

describe("role permissions and scoping", () => {
  it("enforces lead scope per role", () => {
    expect(
      getLeadOwnerFilter({ id: "u1", orgId: "o1", role: "owner_admin", isActive: true }),
    ).toEqual({ mode: "all" });
    expect(
      getLeadOwnerFilter({ id: "u2", orgId: "o1", role: "manager", isActive: true }),
    ).toEqual({ mode: "all" });
    expect(
      getLeadOwnerFilter({ id: "u3", orgId: "o1", role: "agent", isActive: true }),
    ).toEqual({ mode: "owner_only", ownerId: "u3" });
    expect(
      getLeadOwnerFilter({ id: "u4", orgId: "o1", role: "marketing", isActive: true }),
    ).toEqual({ mode: "forbidden" });
  });

  it("enforces CSV export rules per role", () => {
    expect(canExportLeadCsv("owner_admin")).toBe(true);
    expect(canExportLeadCsv("manager", { managerExportApproved: false })).toBe(
      false,
    );
    expect(canExportLeadCsv("manager", { managerExportApproved: true })).toBe(
      true,
    );
    expect(canExportLeadCsv("agent")).toBe(false);
    expect(canExportLeadCsv("marketing")).toBe(false);
    expect(canExportAggregatedReports("marketing")).toBe(true);
    expect(canExportAggregatedReports("agent")).toBe(false);
  });

  it("enforces route access matrix", () => {
    expect(canAccessRoute("owner_admin", "/security")).toBe(true);
    expect(canAccessRoute("owner_admin", "/demo-control")).toBe(true);
    expect(canAccessRoute("manager", "/campaigns")).toBe(true);
    expect(canAccessRoute("manager", "/demo-control")).toBe(false);
    expect(canAccessRoute("agent", "/leads")).toBe(true);
    expect(canAccessRoute("agent", "/campaigns")).toBe(false);
    expect(canAccessRoute("agent", "/security")).toBe(false);
    expect(canAccessRoute("marketing", "/campaigns")).toBe(true);
    expect(canAccessRoute("marketing", "/leads")).toBe(false);
    expect(canAccessRoute("marketing", "/inbox")).toBe(false);
    expect(canAccessRoute("marketing", "/security")).toBe(false);
    expect(getRolePermissions("agent").contactVisibility).toBe(
      "masked_with_reveal",
    );
  });

  it("throws AuthorizationError for inactive or unauthorized users", () => {
    expect(() => assertRole(null, ["owner_admin"])).toThrow(AuthorizationError);
    expect(() =>
      assertRole(
        { id: "u1", orgId: "o1", role: "agent", isActive: false },
        ["agent"],
      ),
    ).toThrow(/inactive/i);
    expect(() =>
      assertRole(
        { id: "u1", orgId: "o1", role: "agent", isActive: true },
        ["owner_admin"],
      ),
    ).toThrow(/permissions/i);
  });
});

describe("masking serialiser", () => {
  it("exposes full phone and email to owner_admin and manager", () => {
    for (const role of ["owner_admin", "manager"] as const) {
      const serialized = serializeLeadForRole(sampleLead, role);
      expect(serialized.contact.phone).toBe("+919845012210");
      expect(serialized.contact.email).toBe("ramesh.gowda@example.invalid");
      expect(serialized.contact.canReveal).toBe(false);
    }
  });

  it("never includes unmasked phone or email for unrevealed agent", () => {
    const serialized = serializeLeadForRole(sampleLead, "agent");
    const json = JSON.stringify(serialized);

    expect(serialized.contact.phone).toBeNull();
    expect(serialized.contact.email).toBeNull();
    expect(serialized.contact.maskedPhone).toBe("98•••••210");
    expect(serialized.contact.maskedEmail).toBe("r•••••@example.invalid");
    expect(serialized.contact.canReveal).toBe(true);
    expect(json).not.toContain("+919845012210");
    expect(json).not.toContain("9845012210");
    expect(json).not.toContain("ramesh.gowda@example.invalid");
  });

  it("exposes contact fields for agent only when explicitly revealed", () => {
    const serialized = serializeLeadForRole(sampleLead, "agent", {
      revealed: true,
    });
    expect(serialized.contact.phone).toBe("+919845012210");
    expect(serialized.contact.email).toBe("ramesh.gowda@example.invalid");
    expect(serialized.contact.canReveal).toBe(false);
  });

  it("strips all personal identifiers for marketing role", () => {
    const serialized = serializeLeadForRole(sampleLead, "marketing");
    const json = JSON.stringify(serialized);

    expect(serialized.fullName).toBeNull();
    expect(serialized.contact.fullName).toBeNull();
    expect(serialized.contact.phone).toBeNull();
    expect(serialized.contact.email).toBeNull();
    expect(serialized.contact.maskedPhone).toBeNull();
    expect(serialized.contact.maskedEmail).toBeNull();
    expect(serialized.contact.canReveal).toBe(false);
    expect(json).not.toContain("Ramesh Gowda");
    expect(json).not.toContain("9845012210");
    expect(json).not.toContain("ramesh.gowda@example.invalid");
  });
});
