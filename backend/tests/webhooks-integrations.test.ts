import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, count, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv, resetEnvCache } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  campaigns,
  consentRecords,
  contactIdentities,
  creatives,
  integrationEvents,
  leads,
  organizations,
  simulatedMetaLeads,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import {
  LINKEDIN_SIMULATED_SIGNATURE_HEADER,
  signLinkedinSimulatedPayload,
  verifyLinkedinSimulatedSignature,
} from "../src/integrations/linkedin/signature.js";
import {
  signMetaHubPayload,
  verifyMetaHubSignature256,
} from "../src/integrations/meta-leads/signature.js";
import { maskWebhookPayload } from "../src/modules/integrations/masking.js";
import { purgeExpiredIntegrationEvents } from "../src/modules/integrations/retention.js";
import { extractEventKey } from "../src/modules/webhooks/service.js";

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

describe("M4b Unit: Raw-body Signature Verification, Event Key & Payload Masking", () => {
  it("verifies Meta X-Hub-Signature-256 on exact raw bytes and rejects wrong secret/length/tampering/re-serialization", () => {
    const secret = "unit-meta-secret-1234567890abcdef";
    const rawFormatted = Buffer.from('{\n  "leadgen_id" : "123456789012345" \n}', "utf8");
    const sig = signMetaHubPayload(rawFormatted, secret);

    expect(verifyMetaHubSignature256(rawFormatted, sig, secret)).toBe(true);
    expect(verifyMetaHubSignature256(rawFormatted, sig, "wrong-secret-0123456789")).toBe(
      false,
    );
    expect(verifyMetaHubSignature256(rawFormatted, undefined, secret)).toBe(false);
    expect(verifyMetaHubSignature256(rawFormatted, "sha256=deadbeef", secret)).toBe(
      false,
    );
    expect(verifyMetaHubSignature256(rawFormatted, "md5=abcd", secret)).toBe(false);

    // Proof that raw bytes matter rather than re-serialized compact JSON
    const reserialized = Buffer.from(
      JSON.stringify(JSON.parse(rawFormatted.toString("utf8"))),
      "utf8",
    );
    expect(verifyMetaHubSignature256(reserialized, sig, secret)).toBe(false);
    const reserializedSig = signMetaHubPayload(reserialized, secret);
    expect(verifyMetaHubSignature256(rawFormatted, reserializedSig, secret)).toBe(
      false,
    );

    const tampered = Buffer.from('{\n  "leadgen_id" : "123456789012346" \n}', "utf8");
    expect(verifyMetaHubSignature256(tampered, sig, secret)).toBe(false);
  });

  it("verifies isolated LinkedIn simulated signature correctly", () => {
    const secret = "unit-linkedin-secret-1234567890";
    const raw = Buffer.from(JSON.stringify({ leadgenResponseId: "li-unit-1" }), "utf8");
    const sig = signLinkedinSimulatedPayload(raw, secret);

    expect(verifyLinkedinSimulatedSignature(raw, sig, secret)).toBe(true);
    expect(verifyLinkedinSimulatedSignature(raw, "sha256=" + "a".repeat(64), secret)).toBe(
      false,
    );
    expect(verifyLinkedinSimulatedSignature(raw, "invalid", secret)).toBe(false);
  });

  it("extracts deterministic idempotent event keys for valid and fallback payloads", () => {
    const metaPayload = {
      object: "page",
      entry: [
        {
          changes: [
            {
              field: "leadgen",
              value: { leadgen_id: "987654321012345", form_id: "F1" },
            },
          ],
        },
      ],
    };
    expect(
      extractEventKey(
        "meta_leads",
        Buffer.from(JSON.stringify(metaPayload)),
        metaPayload,
      ),
    ).toBe("987654321012345");

    const invalidBuf = Buffer.from('{"broken":true}', "utf8");
    const k1 = extractEventKey("meta_leads", invalidBuf, { broken: true });
    const k2 = extractEventKey("meta_leads", invalidBuf, { broken: true });
    expect(k1).toBe(k2);
    expect(k1.startsWith("invalid-")).toBe(true);
  });

  it("masks phone numbers and email addresses recursively in webhook payloads", () => {
    const masked = maskWebhookPayload({
      fullName: "Arjun Rao",
      phone: "+919845012345",
      email: "arjun.rao@example.com",
      field_data: [
        { name: "phone_number", values: ["+919900112233"] },
        { name: "email", values: ["lead.test@domain.in"] },
      ],
    });
    const dump = JSON.stringify(masked);
    expect(dump).not.toContain("9845012345");
    expect(dump).not.toContain("9900112233");
    expect(dump).not.toContain("arjun.rao@example.com");
    expect(dump).not.toContain("lead.test@domain.in");
  });
});

describe("M4b Integration: Signed Webhooks, Replay, Simulators, RBAC & Purge", () => {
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

  it("handles Meta GET verify handshake (403 invalid, 200 valid challenge)", async () => {
    const env = getEnv();
    const badRes = await app.inject({
      method: "GET",
      url: "/api/webhooks/meta-leads?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=12345",
    });
    expect(badRes.statusCode).toBe(403);

    const okRes = await app.inject({
      method: "GET",
      url: `/api/webhooks/meta-leads?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(env.META_LEADS_VERIFY_TOKEN!)}&hub.challenge=royal-challenge-99`,
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body).toBe("royal-challenge-99");
  });

  it("returns 401 and stores zero rows on invalid/missing webhook signatures (no cookies or CORS)", async () => {
    const db = getDb();
    const [beforeRow] = await db
      .select({ total: count() })
      .from(integrationEvents);
    const beforeCount = beforeRow?.total ?? 0;

    const raw = Buffer.from(JSON.stringify({ object: "page", entry: [] }), "utf8");
    const badMeta = await app.inject({
      method: "POST",
      url: "/api/webhooks/meta-leads",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com",
        "x-hub-signature-256": "sha256=" + "0".repeat(64),
      },
      payload: raw,
    });
    expect(badMeta.statusCode).toBe(401);
    expect(badMeta.headers["set-cookie"]).toBeUndefined();
    expect(badMeta.headers["access-control-allow-origin"]).toBeUndefined();

    const badLinkedin = await app.inject({
      method: "POST",
      url: "/api/webhooks/linkedin-leads",
      headers: {
        "content-type": "application/json",
        [LINKEDIN_SIMULATED_SIGNATURE_HEADER]: "sha256=" + "1".repeat(64),
      },
      payload: raw,
    });
    expect(badLinkedin.statusCode).toBe(401);

    const [afterRow] = await db
      .select({ total: count() })
      .from(integrationEvents);
    const afterCount = afterRow?.total ?? 0;
    expect(Number(afterCount)).toBe(Number(beforeCount));
  });

  it("verifies raw-byte signature on pretty-printed JSON, ingests idempotently with attribution + enquiry consent only, and never logs payload PII", async () => {
    const db = getDb();
    const env = getEnv();
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    const [metaCampaign] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.orgId, org!.id), eq(campaigns.channel, "meta")))
      .limit(1);
    const [metaCreative] = await db
      .select()
      .from(creatives)
      .where(and(eq(creatives.orgId, org!.id), eq(creatives.campaignId, metaCampaign!.id)))
      .limit(1);

    const leadgenId = "7766554433221199";
    const uniquePhone = "+919000776655";
    const uniqueEmail = "priya.nair.wh@example.com";

    await db.insert(simulatedMetaLeads).values({
      orgId: org!.id,
      leadgenId,
      formId: "META-TEST-FORM",
      formName: "Test Meta Form",
      pageId: "PAGE-TEST",
      campaignExtId: metaCampaign!.externalCampaignId,
      adsetExtId: "ADSET-TEST",
      adExtId: metaCreative?.externalAdId ?? null,
      fullName: "Priya Nair Webhook",
      phone: uniquePhone,
      email: uniqueEmail,
      city: "Bengaluru",
      locality: "Sarjapur Road",
      budgetText: "12000000",
      preferredLanguage: "en",
      fieldData: { phone_number: uniquePhone, email: uniqueEmail },
    });

    const envelope = {
      object: "page",
      entry: [
        {
          changes: [
            {
              field: "leadgen",
              value: {
                leadgen_id: leadgenId,
                form_id: "META-TEST-FORM",
                campaign_id: metaCampaign!.externalCampaignId,
                ad_id: metaCreative?.externalAdId ?? null,
              },
            },
          ],
        },
      ],
    };

    // Pretty-printed JSON with extra whitespace -> exact raw bytes must be hashed!
    const prettyRaw = Buffer.from(JSON.stringify(envelope, null, 2) + "\n", "utf8");
    const compactSig = signMetaHubPayload(
      Buffer.from(JSON.stringify(envelope), "utf8"),
      env.META_APP_SECRET!,
    );

    const mismatchRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/meta-leads",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": compactSig,
      },
      payload: prettyRaw,
    });
    expect(mismatchRes.statusCode).toBe(401);

    const logSpyInfo = vi.spyOn(app.log, "info");
    const logSpyWarn = vi.spyOn(app.log, "warn");
    const logSpyErr = vi.spyOn(app.log, "error");

    const prettySig = signMetaHubPayload(prettyRaw, env.META_APP_SECRET!);
    const firstRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/meta-leads",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": prettySig,
      },
      payload: prettyRaw,
    });
    expect(firstRes.statusCode).toBe(200);
    expect(firstRes.json().status).toBe("processed");

    // Duplicate delivery with same event_key -> creates NO duplicate lead
    const dupRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/meta-leads",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": prettySig,
      },
      payload: prettyRaw,
    });
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.json().status).toBe("duplicate");

    const loggedText = [...logSpyInfo.mock.calls, ...logSpyWarn.mock.calls, ...logSpyErr.mock.calls]
      .map((args) => JSON.stringify(args))
      .join("\n");
    logSpyInfo.mockRestore();
    logSpyWarn.mockRestore();
    logSpyErr.mockRestore();
    expect(loggedText).not.toContain("9000776655");
    expect(loggedText).not.toContain(uniqueEmail);

    const matchingIdentities = await db
      .select()
      .from(contactIdentities)
      .where(
        and(
          eq(contactIdentities.orgId, org!.id),
          eq(contactIdentities.metaLeadId, leadgenId),
        ),
      );
    expect(matchingIdentities).toHaveLength(1);

    const matchingLeads = await db
      .select()
      .from(leads)
      .where(eq(leads.contactId, matchingIdentities[0]!.contactId));
    expect(matchingLeads).toHaveLength(1);
    expect(matchingLeads[0]!.isDemoSeed).toBe(true);
    expect(matchingLeads[0]!.source).toBe("meta");
    expect(matchingLeads[0]!.tags).toContain("Meta Lead Ad (Simulated)");
    expect(matchingLeads[0]!.campaignId).toBe(metaCampaign!.id);

    const consents = await db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.contactId, matchingIdentities[0]!.contactId));
    expect(consents.some((c) => c.purpose === "enquiry_contact" && c.status === "granted")).toBe(
      true,
    );
    expect(consents.some((c) => c.purpose === "marketing_updates")).toBe(false);
  });

  it("persists processing failures as failed + returns 200, then replays idempotently once fixed", async () => {
    const db = getDb();
    const env = getEnv();
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);

    const missingLeadgenId = "5544332211009988";
    const raw = Buffer.from(
      JSON.stringify({
        object: "page",
        entry: [
          {
            changes: [
              {
                field: "leadgen",
                value: { leadgen_id: missingLeadgenId, form_id: "FAIL-THEN-FIX" },
              },
            ],
          },
        ],
      }),
      "utf8",
    );
    const sig = signMetaHubPayload(raw, env.META_APP_SECRET!);

    // Valid signature but simulated_meta_leads row missing -> 200 + stored as failed
    const failRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/meta-leads",
      headers: { "content-type": "application/json", "x-hub-signature-256": sig },
      payload: raw,
    });
    expect(failRes.statusCode).toBe(200);
    expect(failRes.json().status).toBe("failed");
    const eventId = failRes.json().eventId as string;

    const [failedEvent] = await db
      .select()
      .from(integrationEvents)
      .where(eq(integrationEvents.id, eventId))
      .limit(1);
    expect(failedEvent?.status).toBe("failed");
    expect(failedEvent?.error).toContain("5544332211009988");

    // Seed the missing row, then replay twice -> processed first time, idempotent second time
    await db.insert(simulatedMetaLeads).values({
      orgId: org!.id,
      leadgenId: missingLeadgenId,
      formId: "FAIL-THEN-FIX",
      formName: "Recovered Form",
      pageId: "PAGE-TEST",
      fullName: "Recovered Meta Lead",
      phone: "+919000554433",
      email: "recovered.meta@example.com",
      locality: "Yelahanka",
      preferredLanguage: "en",
      fieldData: { full_name: "Recovered Meta Lead", phone_number: "+919000554433" },
    });

    const replay1 = await app.inject({
      method: "POST",
      url: `/api/integrations/events/${eventId}/replay`,
      headers: { cookie: ownerCookie },
    });
    expect(replay1.statusCode).toBe(200);
    expect(replay1.json().reprocessed).toBe(true);
    expect(replay1.json().event.status).toBe("processed");
    expect(replay1.json().event.replayCount).toBe(1);

    const replay2 = await app.inject({
      method: "POST",
      url: `/api/integrations/events/${eventId}/replay`,
      headers: { cookie: ownerCookie },
    });
    expect(replay2.statusCode).toBe(200);
    expect(replay2.json().reprocessed).toBe(false);

    const identities = await db
      .select()
      .from(contactIdentities)
      .where(
        and(
          eq(contactIdentities.orgId, org!.id),
          eq(contactIdentities.metaLeadId, missingLeadgenId),
        ),
      );
    expect(identities).toHaveLength(1);
  });

  it("enforces RBAC (Agent 403, Marketing counts-only & 403 on payloads/replay), masks viewer payloads, and gates simulators behind DEMO_MODE=true", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const marketingCookie = await signInAsRole(app, "marketing");
    const agentCookie = await signInAsRole(app, "agent");
    const managerCookie = await signInAsRole(app, "manager");

    // Simulate a LinkedIn lead as Owner cleanly
    const simLi = await app.inject({
      method: "POST",
      url: "/api/integrations/simulate/linkedin-lead",
      headers: { cookie: ownerCookie },
      payload: {},
    });
    expect(simLi.statusCode).toBe(200);
    expect(simLi.json().label).toBe("Simulated");
    expect(simLi.json().createdCount).toBe(1);

    // Owner sees masked payloads in /api/integrations/events
    const ownerEvents = await app.inject({
      method: "GET",
      url: "/api/integrations/events?provider=linkedin_leads&pageSize=10",
      headers: { cookie: ownerCookie },
    });
    expect(ownerEvents.statusCode).toBe(200);
    const ownerBody = ownerEvents.json();
    expect(ownerBody.payloadsRedactedForRole).toBe(false);
    expect(ownerBody.items.length).toBeGreaterThan(0);
    // Ensure full raw unmasked email from LinkedIn payload is masked in viewer
    expect(JSON.stringify(ownerBody.items[0].payload)).not.toMatch(
      /[a-zA-Z0-9._%+-]{3,}@[a-zA-Z0-9.-]+\.[a-z]{2,}/,
    );

    // Marketing sees counts only (items array empty, payloadsRedactedForRole=true) and 403 on replay/simulators
    const mktEvents = await app.inject({
      method: "GET",
      url: "/api/integrations/events",
      headers: { cookie: marketingCookie },
    });
    expect(mktEvents.statusCode).toBe(200);
    expect(mktEvents.json().payloadsRedactedForRole).toBe(true);
    expect(mktEvents.json().items).toEqual([]);
    const sc = mktEvents.json().statusCounts;
    expect(sc.processed + sc.duplicate + sc.failed + sc.received).toBeGreaterThan(0);
    expect(sc.processed).toBeGreaterThan(0);

    const someEventId = ownerBody.items[0].id as string;
    const mktReplay = await app.inject({
      method: "POST",
      url: `/api/integrations/events/${someEventId}/replay`,
      headers: { cookie: marketingCookie },
    });
    expect(mktReplay.statusCode).toBe(403);

    // Agent gets 403 across all integrations endpoints
    for (const url of [
      "/api/integrations/status",
      "/api/integrations/events",
      "/api/integrations/capi",
    ]) {
      const res = await app.inject({
        method: "GET",
        url,
        headers: { cookie: agentCookie },
      });
      expect(res.statusCode).toBe(403);
    }

    // Manager cannot reveal verify token or run Owner simulators
    const mgrReveal = await app.inject({
      method: "POST",
      url: "/api/integrations/meta-verify-token/reveal",
      headers: { cookie: managerCookie },
    });
    expect(mgrReveal.statusCode).toBe(403);

    const mgrSim = await app.inject({
      method: "POST",
      url: "/api/integrations/simulate/meta-lead",
      headers: { cookie: managerCookie },
      payload: {},
    });
    expect(mgrSim.statusCode).toBe(403);

    // Simulator returns 404 when DEMO_MODE is off
    try {
      vi.stubEnv("DEMO_MODE", "false");
      resetEnvCache();
      const simOffRes = await app.inject({
        method: "POST",
        url: "/api/integrations/simulate/meta-lead",
        headers: { cookie: ownerCookie },
        payload: {},
      });
      expect(simOffRes.statusCode).toBe(404);
    } finally {
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });

  it("purges only expired webhook events according to retention window", async () => {
    const db = getDb();
    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);

    const oldDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
    const freshDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);

    const [oldRow] = await db
      .insert(integrationEvents)
      .values({
        orgId: org!.id,
        provider: "meta_leads",
        eventKey: `purge-old-${Date.now()}`,
        payload: { old: true },
        status: "processed",
        receivedAt: oldDate,
      })
      .returning({ id: integrationEvents.id });

    const [freshRow] = await db
      .insert(integrationEvents)
      .values({
        orgId: org!.id,
        provider: "meta_leads",
        eventKey: `purge-fresh-${Date.now()}`,
        payload: { fresh: true },
        status: "processed",
        receivedAt: freshDate,
      })
      .returning({ id: integrationEvents.id });

    const result = await purgeExpiredIntegrationEvents({ orgId: org!.id });
    expect(result.deletedCount).toBeGreaterThanOrEqual(1);

    const remainingOld = await db
      .select({ id: integrationEvents.id })
      .from(integrationEvents)
      .where(eq(integrationEvents.id, oldRow!.id));
    const remainingFresh = await db
      .select({ id: integrationEvents.id })
      .from(integrationEvents)
      .where(eq(integrationEvents.id, freshRow!.id));

    expect(remainingOld).toHaveLength(0);
    expect(remainingFresh).toHaveLength(1);
  });
});
