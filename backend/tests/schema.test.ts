import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";

describe("Drizzle schema v1", () => {
  it("exports all core M0-M10 domain tables", () => {
    const expectedTables = [
      "organizations",
      "teams",
      "users",
      "sessions",
      "accounts",
      "verifications",
      "rateLimits",
      "contacts",
      "contactIdentities",
      "leads",
      "leadEvents",
      "projects",
      "layouts",
      "plots",
      "parcels",
      "bookings",
      "payments",
      "campaigns",
      "creatives",
      "adSpendDaily",
      "landingPages",
      "events",
      "eventRegistrations",
      "conversations",
      "messageTemplates",
      "messages",
      "tasks",
      "siteVisits",
      "visitFeedback",
      "automationRules",
      "automationRuns",
      "scheduledJobs",
      "notifications",
      "auditLogs",
      "consentRecords",
      "capiEvents",
      "settings",
      "integrationStatus",
    ] as const;

    for (const key of expectedTables) {
      expect(schema[key]).toBeDefined();
    }
  });

  it("supports multi-identity contacts and synthetic demo markers", () => {
    expect(schema.contactIdentities.waId).toBeDefined();
    expect(schema.contactIdentities.bsuid).toBeDefined();
    expect(schema.contactIdentities.metaLeadId).toBeDefined();
    expect(schema.contactIdentities.linkedinLeadId).toBeDefined();
    expect(schema.contacts.isDemoSeed).toBeDefined();
    expect(schema.leads.isDemoSeed).toBeDefined();
    expect(schema.leads.orgId).toBeDefined();
  });
});
