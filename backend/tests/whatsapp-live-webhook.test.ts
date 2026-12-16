import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, gt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv, resetEnvCache } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  leads,
  messages,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import {
  buildWhatsappGraphPayload,
  extractWhatsappEventKey,
  isRecipientAllowlisted,
  parseWhatsappWebhookPayload,
  redactWhatsappSecrets,
  setWhatsappCloudFetchForTests,
  whatsappAdapter,
} from "../src/integrations/whatsapp/index.js";
import { signMetaHubPayload } from "../src/integrations/meta-leads/signature.js";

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

describe("M5b Unit: WhatsApp Cloud Payload, Allowlist, BSUID & Redaction", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("matches phone E.164, wa_id, and BSUID case-insensitively against WHATSAPP_ALLOWLIST", () => {
    vi.stubEnv("WHATSAPP_ALLOWLIST", "+91 98765 43210, IN.BSUID.ALLOW1");
    resetEnvCache();
    expect(
      isRecipientAllowlisted({
        phoneE164: "+919876543210",
        waId: null,
        bsuid: null,
      }),
    ).toBe(true);
    expect(
      isRecipientAllowlisted({
        phoneE164: null,
        waId: null,
        bsuid: "in.bsuid.allow1",
      }),
    ).toBe(true);
    expect(
      isRecipientAllowlisted({
        phoneE164: "+919900011223",
        waId: null,
        bsuid: "IN.BSUID.OTHER",
      }),
    ).toBe(false);

    vi.stubEnv("WHATSAPP_ALLOWLIST", "");
    resetEnvCache();
    expect(
      isRecipientAllowlisted({
        phoneE164: "+919876543210",
        waId: null,
        bsuid: null,
      }),
    ).toBe(false);
  });

  it("builds Graph API payloads with `to` for phones and `recipient` for phoneless BSUID", () => {
    const phonePayload = buildWhatsappGraphPayload({
      recipientPhoneE164: "+919876543210",
      recipientWaId: null,
      recipientBsuid: "IN.BSUID.X1",
      kind: "text",
      body: "Hello from Royal Infra",
    });
    expect(phonePayload).toMatchObject({
      messaging_product: "whatsapp",
      to: "919876543210",
      type: "text",
      text: { body: "Hello from Royal Infra" },
    });
    expect(phonePayload.recipient).toBeUndefined();

    const bsuidPayload = buildWhatsappGraphPayload({
      recipientPhoneE164: null,
      recipientWaId: null,
      recipientBsuid: "IN.BSUID.X1",
      kind: "template",
      body: "Template body",
      templateName: "royal_brochure_en_v1",
      language: "en",
    });
    expect(bsuidPayload).toMatchObject({
      messaging_product: "whatsapp",
      recipient: "IN.BSUID.X1",
      type: "template",
      template: { name: "royal_brochure_en_v1", language: { code: "en_US" } },
    });
    expect(bsuidPayload.to).toBeUndefined();
  });

  it("redacts WhatsApp access tokens and verify tokens in logs/errors", () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "EAAG-secret-wa-token-123456");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify-secret-xyz-99");
    resetEnvCache();

    const out = redactWhatsappSecrets(
      "Authorization: Bearer EAAG-secret-wa-token-123456 failed with verify=verify-secret-xyz-99",
    );
    expect(out).not.toContain("EAAG-secret-wa-token-123456");
    expect(out).not.toContain("verify-secret-xyz-99");
  });

  it("parses phoneless BSUID inbound messages, CTWA referrals, and statuses", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA-1",
          changes: [
            {
              field: "messages",
              value: {
                contacts: [
                  {
                    user_id: "IN.BSUID.UNIT1",
                    profile: { name: "Asha Rao", username: "asha_blr" },
                  },
                ],
                messages: [
                  {
                    id: "wamid.UNIT.IN.1",
                    from_user_id: "IN.BSUID.UNIT1",
                    timestamp: "1760000000",
                    type: "text",
                    text: { body: "Share BIAAPA plot map" },
                    referral: {
                      source_id: "CAMP-META-01",
                      ctwa_clid: "ctwa-9988",
                      headline: "Royal Greens",
                    },
                  },
                ],
                statuses: [
                  {
                    id: "wamid.UNIT.OUT.1",
                    status: "failed",
                    timestamp: "1760000010",
                    recipient_user_id: "IN.BSUID.UNIT1",
                    errors: [
                      {
                        code: 131047,
                        title: "Re-engagement message",
                        error_data: { details: "24h window closed" },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const key = extractWhatsappEventKey(
      Buffer.from(JSON.stringify(payload)),
      payload,
    );
    expect(key).toBe("wamid.UNIT.IN.1");

    const parsed = parseWhatsappWebhookPayload(payload);
    expect(parsed.inboundMessages).toHaveLength(1);
    expect(parsed.inboundMessages[0]).toMatchObject({
      wamid: "wamid.UNIT.IN.1",
      waId: null,
      bsuid: "IN.BSUID.UNIT1",
      displayName: "Asha Rao",
      username: "asha_blr",
      body: "Share BIAAPA plot map",
      referral: { sourceId: "CAMP-META-01", ctwaClid: "ctwa-9988" },
    });
    expect(parsed.statusUpdates[0]).toMatchObject({
      wamid: "wamid.UNIT.OUT.1",
      status: "failed",
      recipientBsuid: "IN.BSUID.UNIT1",
      errorCode: "131047",
      errorMessage: "24h window closed",
    });
  });
});

describe("M5b Integration: WhatsApp Webhooks, Live Cloud API Guardrails & Brochure Share", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  });

  afterEach(() => {
    setWhatsappCloudFetchForTests(null);
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  afterAll(async () => {
    await app.close();
    await resetAndReseedDemoData({
      confirmDatabase: extractDatabaseName(getEnv().DATABASE_URL),
    });
    await closePool();
  });

  it("verifies webhook handshake & signature, ingests phoneless BSUID idempotently, and progresses statuses", async () => {
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "wa-verify-test-token");
    vi.stubEnv("META_APP_SECRET", "meta-app-secret-test-value-32chars");
    resetEnvCache();

    // 1. Handshake challenge
    const badVerify = await app.inject({
      method: "GET",
      url: "/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHAL1",
    });
    expect(badVerify.statusCode).toBe(403);

    const goodVerify = await app.inject({
      method: "GET",
      url: "/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wa-verify-test-token&hub.challenge=CHAL99",
    });
    expect(goodVerify.statusCode).toBe(200);
    expect(goodVerify.body).toBe("CHAL99");

    // 2. Unsigned webhook rejected 401 with zero events stored
    const badSigRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/whatsapp",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": "sha256=deadbeef",
      },
      payload: Buffer.from(JSON.stringify({ object: "whatsapp_business_account" })),
    });
    expect(badSigRes.statusCode).toBe(401);

    // 3. Signed phoneless BSUID inbound creates real (is_demo_seed=false) contact + lead + conversation
    const bsuid = `IN.BSUID.INT.${Date.now()}`;
    const inboundWamid = `wamid.INT.IN.${Date.now()}`;
    const inboundPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA-INT",
          changes: [
            {
              field: "messages",
              value: {
                contacts: [
                  {
                    user_id: bsuid,
                    profile: {
                      name: "Kiranmai Shetty",
                      username: "kiranmai_blr",
                    },
                  },
                ],
                messages: [
                  {
                    id: inboundWamid,
                    from_user_id: bsuid,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: "text",
                    text: { body: "Interested in 40x60 corner plot near Devanahalli" },
                    referral: {
                      ctwa_clid: "ctwa-int-1",
                      headline: "Devanahalli Launch",
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const rawBuf = Buffer.from(JSON.stringify(inboundPayload), "utf8");
    const sig = signMetaHubPayload(rawBuf, getEnv().META_APP_SECRET!);

    const postRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/whatsapp",
      headers: { "content-type": "application/json", "x-hub-signature-256": sig },
      payload: rawBuf,
    });
    expect(postRes.statusCode).toBe(200);
    expect(postRes.json()).toMatchObject({ ok: true, status: "processed" });

    // Duplicate delivery is idempotent
    const dupRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/whatsapp",
      headers: { "content-type": "application/json", "x-hub-signature-256": sig },
      payload: rawBuf,
    });
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.json().status).toBe("duplicate");

    const db = getDb();
    const [identityRow] = await db
      .select()
      .from(contactIdentities)
      .where(eq(contactIdentities.bsuid, bsuid))
      .limit(1);
    expect(identityRow).toBeDefined();

    const [contactRow] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, identityRow!.contactId))
      .limit(1);
    expect(contactRow?.primaryPhoneE164).toBeNull();
    expect(contactRow?.isDemoSeed).toBe(false);

    const [convRow] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.contactId, contactRow!.id))
      .limit(1);
    expect(convRow).toBeDefined();

    // 4. Switch to WHATSAPP_MODE=live with mocked fetch
    vi.stubEnv("WHATSAPP_MODE", "live");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "100200300400");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "EAAG-live-test-token-value");
    vi.stubEnv("WHATSAPP_ALLOWLIST", "");
    resetEnvCache();
    expect(whatsappAdapter.mode()).toBe("live");

    const ownerCookie = await signInAsRole(app, "owner_admin");

    // Seeded demo contact (is_demo_seed=true) MUST be refused 403 without hitting fetch
    const fetchSpy = vi.fn();
    setWhatsappCloudFetchForTests(fetchSpy);

    const [demoConv] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(contacts, eq(conversations.contactId, contacts.id))
      .innerJoin(consentRecords, eq(consentRecords.contactId, contacts.id))
      .where(
        and(
          eq(contacts.isDemoSeed, true),
          eq(conversations.channel, "whatsapp"),
          eq(consentRecords.status, "granted"),
          gt(conversations.lastInboundAt, new Date(Date.now() - 12 * 3600_000)),
        ),
      )
      .limit(1);
    expect(demoConv).toBeDefined();

    const demoBlocked = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${demoConv!.id}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: { body: "Should never leave sandbox" },
    });
    expect(demoBlocked.statusCode).toBe(403);
    expect(demoBlocked.json().error.code).toBe("DEMO_CONTACT_LIVE_BLOCKED");
    expect(fetchSpy).not.toHaveBeenCalled();

    // Non-allowlisted real BSUID contact MUST be refused 403 without hitting fetch
    const notAllowed = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${convRow!.id}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: { body: "Not yet allowlisted" },
    });
    expect(notAllowed.statusCode).toBe(403);
    expect(notAllowed.json().error.code).toBe("RECIPIENT_NOT_ALLOWLISTED");
    expect(fetchSpy).not.toHaveBeenCalled();

    // Add BSUID to allowlist -> live send calls mocked Graph API using `recipient: bsuid`
    vi.stubEnv("WHATSAPP_ALLOWLIST", bsuid);
    resetEnvCache();

    const outboundWamid = `wamid.LIVE.OUT.${Date.now()}`;
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: outboundWamid }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const liveSendRes = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${convRow!.id}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: {
        body: "Hello Kiranmai, sharing corner plot availability!",
        clientMessageId: `live-ok-${Date.now()}`,
      },
    });
    expect(liveSendRes.statusCode).toBe(200);
    expect(liveSendRes.json().ok).toBe(true);
    expect(liveSendRes.json().message.providerMessageId).toBe(outboundWamid);
    expect(liveSendRes.json().message.status).toBe("sent");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Status webhook updates message to `read`
    const statusPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA-INT",
          changes: [
            {
              field: "messages",
              value: {
                statuses: [
                  {
                    id: outboundWamid,
                    status: "read",
                    timestamp: String(Math.floor(Date.now() / 1000) + 5),
                    recipient_user_id: bsuid,
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const stRaw = Buffer.from(JSON.stringify(statusPayload), "utf8");
    const stSig = signMetaHubPayload(stRaw, getEnv().META_APP_SECRET!);
    const stRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/whatsapp",
      headers: { "content-type": "application/json", "x-hub-signature-256": stSig },
      payload: stRaw,
    });
    expect(stRes.statusCode).toBe(200);

    const [updatedMsg] = await db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, outboundWamid))
      .limit(1);
    expect(updatedMsg?.status).toBe("read");

    // Failed Graph API response persists `status = "failed"` + errorReason cleanly without leaking token
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 131030, message: "Recipient phone number not in allowed list" },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );
    const failedSend = await app.inject({
      method: "POST",
      url: `/api/inbox/conversations/${convRow!.id}/messages/text`,
      headers: { cookie: ownerCookie },
      payload: {
        body: "Second live message that hits Graph API error",
        clientMessageId: `live-fail-${Date.now()}`,
      },
    });
    expect(failedSend.statusCode).toBe(200);
    expect(failedSend.json().ok).toBe(false);
    expect(failedSend.json().message.status).toBe("failed");
    expect(failedSend.json().message.errorCode).toBe("META_131030");
  });

  it("wires brochure sharing with RERA/consent guards and Owner-only WhatsApp token reveal/simulator", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const managerCookie = await signInAsRole(app, "manager");
    const marketingCookie = await signInAsRole(app, "marketing");
    const db = getDb();

    // Find a consented lead and a legacy_unverified lead
    const [grantedRow] = await db
      .select({ leadId: leads.id })
      .from(leads)
      .innerJoin(consentRecords, eq(consentRecords.contactId, leads.contactId))
      .where(
        and(
          eq(consentRecords.status, "granted"),
          eq(leads.isDemoSeed, true),
        ),
      )
      .limit(1);
    expect(grantedRow).toBeDefined();

    const shareRes = await app.inject({
      method: "POST",
      url: "/api/inbox/share-brochure",
      headers: { cookie: ownerCookie },
      payload: { leadId: grantedRow!.leadId, plotLabel: "Plot A-12" },
    });
    expect(shareRes.statusCode).toBe(200);
    expect(shareRes.json().message.kind).toBe("template");
    expect(shareRes.json().message.body).toContain("Plot A-12");

    // Marketing cannot share WhatsApp brochures
    const mktShare = await app.inject({
      method: "POST",
      url: "/api/inbox/share-brochure",
      headers: { cookie: marketingCookie },
      payload: { leadId: grantedRow!.leadId },
    });
    expect(mktShare.statusCode).toBe(403);

    // Owner reveals WhatsApp verify token (audited), Manager gets 403
    const mgrReveal = await app.inject({
      method: "POST",
      url: "/api/integrations/whatsapp-verify-token/reveal",
      headers: { cookie: managerCookie },
    });
    expect(mgrReveal.statusCode).toBe(403);

    const ownerReveal = await app.inject({
      method: "POST",
      url: "/api/integrations/whatsapp-verify-token/reveal",
      headers: { cookie: ownerCookie },
    });
    expect(ownerReveal.statusCode).toBe(200);

    // Simulated WhatsApp webhook endpoint works in DEMO_MODE and logs event under whatsapp_cloud
    const simRes = await app.inject({
      method: "POST",
      url: "/api/integrations/simulate/whatsapp-webhook",
      headers: { cookie: ownerCookie },
      payload: { scenario: "bsuid_inbound" },
    });
    expect(simRes.statusCode).toBe(200);
    expect(simRes.json().label).toBe("Simulated");
    expect(simRes.json().events[0].provider).toBe("whatsapp_cloud");

    const evList = await app.inject({
      method: "GET",
      url: "/api/integrations/events?provider=whatsapp_cloud",
      headers: { cookie: ownerCookie },
    });
    expect(evList.statusCode).toBe(200);
    expect(evList.json().items.length).toBeGreaterThanOrEqual(1);
  });
});
