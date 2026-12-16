import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, count, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  capiEvents,
  contactIdentities,
  contacts,
  leads,
  organizations,
  plots,
  projects,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import {
  buildSimulatedCapiPayload,
  DEFAULT_CAPI_STAGE_MAPPING,
  normalizeAndHashAlphaToken,
  normalizeAndHashEmail,
  normalizeAndHashPhone,
  resolveCapiEventForStage,
} from "../src/integrations/capi/payload-builder.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return arr
    .map((entry) => entry.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signInAsRole(
  app: FastifyInstance,
  role: "owner_admin" | "manager" | "agent" | "marketing",
) {
  const res = await app.inject({
    method: "POST",
    url: "/api/demo/role-switch",
    payload: { role },
  });
  expect(res.statusCode).toBe(200);
  return extractCookie(res.headers["set-cookie"]);
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

describe("M4b Unit: CAPI Customer Information Normalization, SHA-256 & Stage Mapping", () => {
  it("normalizes email, phone, name and city per Meta CAPI rules before SHA-256 hashing", () => {
    // Explicit SHA-256 hex vectors matching Meta CAPI Customer Information Parameters docs
    expect(normalizeAndHashEmail("  Joe@Example.COM\n")).toBe(
      "2481f36dfc515ca76451aaadf1399026942a01ee50c6d0a61988b43cef039bc2",
    );
    expect(normalizeAndHashEmail("  Asha.Patel@Example.COM ")).toBe(
      "21cc2e2de7f657a1285e6217deed683a78e5b000ab175ba9b5a8fb2304b98c32",
    );
    expect(normalizeAndHashEmail("   ")).toBeNull();

    // Strip '+', formatting, spaces and leading zeros -> digits only with country code
    expect(normalizeAndHashPhone("+91 98450-99887")).toBe(
      "8028a93672dd8d013787ae89f403e3a53ffb8843e0c608e8a08230ab8ab7b504",
    );
    expect(normalizeAndHashPhone("0091-98450-99887")).toBe(
      "8028a93672dd8d013787ae89f403e3a53ffb8843e0c608e8a08230ab8ab7b504",
    );
    expect(normalizeAndHashPhone("+1 (650) 555-1234")).toBe(
      "6069d14bf122fdfd931dc7beb58e5dfbba395b1faf05bdcd42d12358d63d8599",
    );
    expect(normalizeAndHashPhone("12345")).toBeNull();

    // NFD diacritics + lowercase + strip non-alphanumeric
    expect(normalizeAndHashAlphaToken("  Jóhn-Paul  ")).toBe(sha256("johnpaul"));
    expect(normalizeAndHashAlphaToken("Bengaluru Urban")).toBe(
      sha256("bengaluruurban"),
    );
  });

  it("builds a zero-PII simulated CAPI payload with hashed user_data and event_id", () => {
    const payload = buildSimulatedCapiPayload({
      eventName: "Lead_Qualified",
      eventId: "capi-test-evt-1",
      eventTimeSec: 1_760_000_000,
      leadId: "00000000-0000-4000-8000-000000000123",
      stage: "qualified",
      fullName: "Rohan Deshmukh",
      phoneE164: "+919900011223",
      email: "Rohan.D@Example.com",
      city: "Bengaluru",
      locality: "Devanahalli",
    });

    expect(payload.event_name).toBe("Lead_Qualified");
    expect(payload.event_id).toBe("capi-test-evt-1");
    expect(payload.event_time).toBe(1_760_000_000);
    expect(payload.action_source).toBe("system_generated");
    expect(payload.user_data.em).toEqual([sha256("rohan.d@example.com")]);
    expect(payload.user_data.ph).toEqual([sha256("919900011223")]);
    expect(payload.user_data.fn).toEqual([sha256("rohan")]);
    expect(payload.user_data.ln).toEqual([sha256("deshmukh")]);
    expect(payload.user_data.ct).toEqual([sha256("bengaluru")]);
    expect(payload.custom_data).toEqual({
      lead_id: "00000000-0000-4000-8000-000000000123",
      crm_stage: "qualified",
    });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("Rohan");
    expect(serialized).not.toContain("9900011223");
    expect(serialized).not.toContain("rohan.d@example.com");
  });

  it("resolves stage-to-event mappings cleanly with defaults and custom overrides", () => {
    expect(resolveCapiEventForStage("qualified", DEFAULT_CAPI_STAGE_MAPPING)).toBe(
      "Lead_Qualified",
    );
    expect(resolveCapiEventForStage("visited", DEFAULT_CAPI_STAGE_MAPPING)).toBe(
      "SiteVisitCompleted",
    );
    expect(resolveCapiEventForStage("booked", DEFAULT_CAPI_STAGE_MAPPING)).toBe(
      "Purchase",
    );
    expect(resolveCapiEventForStage("new", DEFAULT_CAPI_STAGE_MAPPING)).toBeNull();
    expect(resolveCapiEventForStage("lost", DEFAULT_CAPI_STAGE_MAPPING)).toBeNull();
    expect(
      resolveCapiEventForStage("negotiation", { negotiation: "InitiateCheckout" }),
    ).toBe("InitiateCheckout");
  });
});

describe("M4b Integration: Simulated CAPI Event Generation & Deduplication", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await resetAndReseedDemoData({
      confirmDatabase: extractDatabaseName(getEnv().DATABASE_URL),
    });
    await closePool();
  });

  it("creates one CAPI event per (lead, event_name) ONLY for leads with meta_lead_id, including Purchase on booking", async () => {
    const db = getDb();
    const ownerCookie = await signInAsRole(app, "owner_admin");

    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    const [availPlot] = await db
      .select({ id: plots.id, projectId: plots.projectId, totalPrice: plots.totalPriceInr })
      .from(plots)
      .where(eq(plots.status, "available"))
      .limit(1);
    expect(org && availPlot).toBeTruthy();

    // 1. Create a lead WITHOUT meta_lead_id and move to qualified -> 0 CAPI rows
    const nonMetaRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: ownerCookie },
      payload: {
        fullName: "NonMeta Capi Test",
        phone: "+919701001122",
        email: "nonmeta.capi@example.com",
        source: "landing_page",
        locality: "Whitefield",
      },
    });
    expect(nonMetaRes.statusCode).toBe(201);
    const nonMetaLeadId = nonMetaRes.json().item.id as string;

    const patchNonMeta = await app.inject({
      method: "PATCH",
      url: `/api/leads/${nonMetaLeadId}`,
      headers: { cookie: ownerCookie },
      payload: { stage: "qualified" },
    });
    expect(patchNonMeta.statusCode).toBe(200);

    const [nonMetaCount] = await db
      .select({ cnt: count() })
      .from(capiEvents)
      .where(eq(capiEvents.leadId, nonMetaLeadId));
    expect(Number(nonMetaCount?.cnt ?? 0)).toBe(0);

    // 2. Create a lead WITH a meta_lead_id in contact_identities
    const metaRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: ownerCookie },
      payload: {
        fullName: "Kavya Shetty",
        phone: "+919701003344",
        email: "kavya.shetty.capi@example.com",
        source: "meta",
        locality: "Devanahalli",
      },
    });
    expect(metaRes.statusCode).toBe(201);
    const metaLeadId = metaRes.json().item.id as string;
    const [metaLeadRow] = await db
      .select({ contactId: leads.contactId })
      .from(leads)
      .where(eq(leads.id, metaLeadId))
      .limit(1);

    const existingId = await db
      .select({ id: contactIdentities.id })
      .from(contactIdentities)
      .where(eq(contactIdentities.contactId, metaLeadRow!.contactId))
      .limit(1);
    if (existingId[0]) {
      await db
        .update(contactIdentities)
        .set({ metaLeadId: "8877665544332211" })
        .where(eq(contactIdentities.id, existingId[0].id));
    } else {
      await db.insert(contactIdentities).values({
        orgId: org!.id,
        contactId: metaLeadRow!.contactId,
        metaLeadId: "8877665544332211",
      });
    }

    // Move to qualified -> creates Lead_Qualified
    const q1 = await app.inject({
      method: "PATCH",
      url: `/api/leads/${metaLeadId}`,
      headers: { cookie: ownerCookie },
      payload: { stage: "qualified" },
    });
    expect(q1.statusCode).toBe(200);

    // Revisit stage contacted then qualified again -> deduplicated, still 1 Lead_Qualified row
    await app.inject({
      method: "PATCH",
      url: `/api/leads/${metaLeadId}`,
      headers: { cookie: ownerCookie },
      payload: { stage: "contacted" },
    });
    await app.inject({
      method: "PATCH",
      url: `/api/leads/${metaLeadId}`,
      headers: { cookie: ownerCookie },
      payload: { stage: "qualified" },
    });

    const qualifiedRows = await db
      .select()
      .from(capiEvents)
      .where(
        and(
          eq(capiEvents.leadId, metaLeadId),
          eq(capiEvents.eventName, "Lead_Qualified"),
        ),
      );
    expect(qualifiedRows).toHaveLength(1);
    expect(qualifiedRows[0]!.status).toBe("simulated");
    const serializedQual = JSON.stringify(qualifiedRows[0]!.payload);
    expect(serializedQual).toContain(sha256("919701003344"));
    expect(serializedQual).not.toContain("9701003344");
    expect(serializedQual).not.toContain("kavya.shetty.capi@example.com");

    // Confirm contact PII exists cleanly only in contacts, never in capi_events
    const [contactRow] = await db
      .select({ phone: contacts.primaryPhoneE164 })
      .from(contacts)
      .where(eq(contacts.id, metaLeadRow!.contactId));
    expect(contactRow?.phone).toBe("+919701003344");

    // Book the plot for this Meta lead -> writes Purchase CAPI event inside booking transaction
    const [proj] = await db
      .select({ reraStatus: projects.reraStatus, reraNumber: projects.reraNumber })
      .from(projects)
      .where(eq(projects.id, availPlot!.projectId))
      .limit(1);
    if (proj?.reraStatus === "registered" && !proj.reraNumber) {
      await db
        .update(projects)
        .set({ reraNumber: "PRM/KA/RERA/TEST-CAPI" })
        .where(eq(projects.id, availPlot!.projectId));
    }

    const total = Number(availPlot!.totalPrice);
    const token = Math.round(total * 0.1);
    const bookingRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: {
        cookie: ownerCookie,
        "idempotency-key": `capi-book-${Date.now()}`,
      },
      payload: {
        assetType: "plot",
        assetId: availPlot!.id,
        leadId: metaLeadId,
        scheduleTemplate: "custom",
        tokenAmountInr: token,
        milestones: [
          {
            milestoneName: "Booking Token",
            dueDate: "2026-12-20",
            amountInr: token,
          },
          {
            milestoneName: "Remainder",
            dueDate: "2027-01-20",
            amountInr: total - token,
          },
        ],
      },
    });
    expect(bookingRes.statusCode).toBe(201);

    const purchaseRows = await db
      .select()
      .from(capiEvents)
      .where(
        and(
          eq(capiEvents.leadId, metaLeadId),
          eq(capiEvents.eventName, "Purchase"),
        ),
      );
    expect(purchaseRows).toHaveLength(1);
    expect(purchaseRows[0]!.status).toBe("simulated");
  });
});
