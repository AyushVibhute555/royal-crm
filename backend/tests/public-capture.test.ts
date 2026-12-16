import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, count, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  consentRecords,
  contacts,
  landingPages,
  leadEvents,
  leads,
  notifications,
  publicSubmissionRateLimits,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import {
  createFormToken,
  hmacIp,
  hmacPhone,
  sanitizeVisitorText,
  verifyFormToken,
} from "../src/modules/public-capture/crypto.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return arr
    .map((entry) => entry.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signInAsOwner(app: FastifyInstance) {
  const res = await app.inject({
    method: "POST",
    url: "/api/demo/role-switch",
    payload: { role: "owner_admin" },
  });
  expect(res.statusCode).toBe(200);
  return extractCookie(res.headers["set-cookie"]);
}

describe("M4a Unit: Form tokens, context-separated HMACs, & visitor sanitization", () => {
  it("enforces token min delay (<2s), expiry (2h), and slug mismatch", () => {
    const issuedAt = 1_700_000_000_000;
    const secret = "unit-test-secret-0123456789abcdef";
    const { token } = createFormToken({
      slug: "royal-greens-devanahalli",
      nowMs: issuedAt,
      secretOverride: secret,
    });

    const tooFast = verifyFormToken({
      token,
      expectedSlug: "royal-greens-devanahalli",
      nowMs: issuedAt + 1_500,
      secretOverride: secret,
    });
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) expect(tooFast.code).toBe("SUBMISSION_TOO_FAST");

    const wrongSlug = verifyFormToken({
      token,
      expectedSlug: "other-slug",
      nowMs: issuedAt + 5_000,
      secretOverride: secret,
    });
    expect(wrongSlug.ok).toBe(false);

    const expired = verifyFormToken({
      token,
      expectedSlug: "royal-greens-devanahalli",
      nowMs: issuedAt + 2 * 60 * 60 * 1000 + 1,
      secretOverride: secret,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.code).toBe("FORM_TOKEN_EXPIRED");

    const ok = verifyFormToken({
      token,
      expectedSlug: "royal-greens-devanahalli",
      nowMs: issuedAt + 3_000,
      secretOverride: secret,
    });
    expect(ok.ok).toBe(true);
  });

  it("uses distinct HMAC context prefixes for phone and IP", () => {
    const secret = "unit-test-secret-0123456789abcdef";
    const sameInput = "127.0.0.1";
    expect(hmacPhone(sameInput, secret)).not.toBe(hmacIp(sameInput, secret));
  });

  it("strips control characters and caps lengths", () => {
    expect(sanitizeVisitorText("Hello\x00\r\nWorld  ", 50)).toBe("Hello World");
    expect(sanitizeVisitorText("X".repeat(250), 120)?.length).toBe(120);
  });
});

describe("M4a Integration: Hardened Public Lead Capture, Rate Limits, Attribution & Consents", () => {
  let app: FastifyInstance;
  const SLUG = "royal-greens-devanahalli";

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("creates unassigned lead with attribution & ONLY enquiry_contact consent when WhatsApp checkbox unticked, plus CSV-injection neutralised on export", async () => {
    const db = getDb();
    const { token } = createFormToken({
      slug: SLUG,
      nowMs: Date.now() - 5_000,
    });

    const uniquePhone = "9845991100";
    const submitRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: token,
        fullName: "Nandini Kulkarni",
        phone: uniquePhone,
        email: "nandini.kulkarni@example.invalid",
        preferredLanguage: "en",
        city: "Bengaluru",
        locality: "Hebbal",
        consentEnquiry: true,
        consentMarketing: false,
        utmSource: "meta",
        utmMedium: "paid_social",
        utmCampaign: "meta-royal-greens",
        utmContent: "=cmd|' /C calc'!A0",
        fbclid: "fb.test.123",
        gclid: null,
        referrer: "https://instagram.com/ad/1",
      },
    });
    expect(submitRes.statusCode).toBe(200);
    const body = submitRes.json();
    expect(body).toEqual({
      ok: true,
      message: "Thank you. Our property advisor will reach out to you shortly.",
      redirectTo: `/lp/${SLUG}/thanks`,
    });

    const [createdContact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.primaryPhoneE164, `+91${uniquePhone}`))
      .limit(1);
    expect(createdContact).toBeTruthy();

    const [createdLead] = await db
      .select()
      .from(leads)
      .where(eq(leads.contactId, createdContact!.id))
      .limit(1);
    expect(createdLead).toBeTruthy();
    expect(createdLead!.ownerId).toBeNull();
    expect(createdLead!.source).toBe("landing_page");
    expect(createdLead!.utmCampaign).toBe("meta-royal-greens");
    expect(createdLead!.fbclid).toBe("fb.test.123");

    // Marketing consent NOT ticked -> NO marketing_updates consent record created!
    const consents = await db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.leadId, createdLead!.id));
    expect(consents.length).toBe(1);
    expect(consents[0]!.purpose).toBe("enquiry_contact");
    expect(consents[0]!.status).toBe("granted");
    expect(consents[0]!.noticeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(consents[0]!.pageSlug).toBe(SLUG);

    // Owner exports filtered leads CSV -> malicious utmContent / string must stay neutralised
    const ownerCookie = await signInAsOwner(app);
    const exportRes = await app.inject({
      method: "POST",
      url: "/api/leads/export",
      headers: { cookie: ownerCookie },
      payload: {
        reason: "Check attribution neutralisation in CSV export",
        includeUnmasked: false,
        filters: { q: "Nandini Kulkarni" },
      },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.body).toContain("Nandini Kulkarni");
    expect(exportRes.body).toContain("'=cmd|' /C calc'!A0");

    // Promote lead stage to qualified, then re-enquire WITH consentMarketing = true
    await db
      .update(leads)
      .set({ stage: "qualified" })
      .where(eq(leads.id, createdLead!.id));

    const token2 = createFormToken({
      slug: SLUG,
      nowMs: Date.now() - 5_000,
    }).token;
    const reEnqRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: token2,
        fullName: "Nandini Kulkarni",
        phone: uniquePhone,
        preferredLanguage: "kn",
        consentEnquiry: true,
        consentMarketing: true,
      },
    });
    expect(reEnqRes.statusCode).toBe(200);
    // Identical generic response on duplicate
    expect(reEnqRes.json()).toEqual(body);

    // Stage MUST NOT revert from qualified
    const [afterReEnq] = await db
      .select()
      .from(leads)
      .where(eq(leads.id, createdLead!.id))
      .limit(1);
    expect(afterReEnq!.stage).toBe("qualified");

    const reEvents = await db
      .select()
      .from(leadEvents)
      .where(
        and(
          eq(leadEvents.leadId, createdLead!.id),
          eq(leadEvents.eventType, "re_enquired"),
        ),
      );
    expect(reEvents.length).toBe(1);

    const notifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.linkUrl, `/leads/${createdLead!.id}`));
    expect(notifs.length).toBeGreaterThanOrEqual(2);

    const consentsAfter = await db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.leadId, createdLead!.id));
    expect(consentsAfter.some((c) => c.purpose === "marketing_updates")).toBe(
      true,
    );

    // STEP 0(c): Owner assigns the unassigned public lead via bulk assign -> then assigned re-enquiry notifies owner only
    const optsRes = await app.inject({
      method: "GET",
      url: "/api/leads/options",
      headers: { cookie: ownerCookie },
    });
    const firstAgent = (optsRes.json().owners as { id: string; role: string }[]).find(
      (o) => o.role === "agent",
    )!;
    const bulkAssignRes = await app.inject({
      method: "POST",
      url: "/api/leads/bulk",
      headers: { cookie: ownerCookie },
      payload: {
        leadIds: [createdLead!.id],
        action: "assign",
        ownerId: firstAgent.id,
      },
    });
    expect(bulkAssignRes.statusCode).toBe(200);
    expect(bulkAssignRes.json().updatedCount).toBe(1);

    // Verify phone rate limit reset or use email match check with 3rd submission (attempt 3 of 3/hr)
    const token3 = createFormToken({
      slug: SLUG,
      nowMs: Date.now() - 5_000,
    }).token;
    const assignedReEnq = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: token3,
        fullName: "Nandini Kulkarni",
        phone: uniquePhone,
        preferredLanguage: "en",
        consentEnquiry: true,
        consentMarketing: false,
      },
    });
    expect(assignedReEnq.statusCode).toBe(200);
    const ownerNotifs = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.linkUrl, `/leads/${createdLead!.id}`),
          eq(notifications.userId, firstAgent.id),
        ),
      );
    expect(ownerNotifs.length).toBeGreaterThanOrEqual(1);
  });

  it("handles honeypot silently, rejects <2s submit & >10KB body, filters crawler views, and enforces 3/hr DB phone limit", async () => {
    const db = getDb();
    const [beforeLp] = await db
      .select()
      .from(landingPages)
      .where(eq(landingPages.slug, SLUG))
      .limit(1);

    // Crawler view must not increment viewsCount
    const botView = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/view`,
      headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" },
    });
    expect(botView.statusCode).toBe(200);
    expect(botView.json().counted).toBe(false);

    // Real visitor view increments viewsCount
    const humanView = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/view`,
      headers: { "user-agent": "Mozilla/5.0 Chrome/130.0" },
    });
    expect(humanView.statusCode).toBe(200);
    expect(humanView.json().counted).toBe(true);

    const [afterViewLp] = await db
      .select()
      .from(landingPages)
      .where(eq(landingPages.slug, SLUG))
      .limit(1);
    expect(afterViewLp!.viewsCount).toBe(beforeLp!.viewsCount + 1);

    // Honeypot creates nothing & doesn't increment submissionsCount
    const hpToken = createFormToken({
      slug: SLUG,
      nowMs: Date.now() - 5_000,
    }).token;
    const honeypotRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: hpToken,
        fullName: "Bot Triggered",
        phone: "9900001122",
        consentEnquiry: true,
        consentMarketing: false,
        website: "https://spam-link.example",
      },
    });
    expect(honeypotRes.statusCode).toBe(200);
    const [afterHpLp] = await db
      .select()
      .from(landingPages)
      .where(eq(landingPages.slug, SLUG))
      .limit(1);
    expect(afterHpLp!.submissionsCount).toBe(afterViewLp!.submissionsCount);

    // <2s token rejected cleanly
    const freshTokenRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/token`,
    });
    expect(freshTokenRes.statusCode).toBe(200);
    const fastSubmit = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: freshTokenRes.json().token,
        fullName: "Too Fast User",
        phone: "9900003344",
        consentEnquiry: true,
        consentMarketing: false,
      },
    });
    expect(fastSubmit.statusCode).toBe(400);
    expect(fastSubmit.json().error.code).toBe("SUBMISSION_TOO_FAST");

    // >10KB payload rejected with 413
    const hugeNote = "x".repeat(12_000);
    const oversizeRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: hpToken,
        fullName: "Large Body",
        phone: "9900005566",
        consentEnquiry: true,
        note: hugeNote,
      },
    });
    expect(oversizeRes.statusCode).toBe(413);

    // 3/hr DB-backed phone rate limit: 4th submission in 1 hr returns 429
    const limitedPhone = "9880998877";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const t = createFormToken({ slug: SLUG, nowMs: Date.now() - 5_000 }).token;
      const okRes = await app.inject({
        method: "POST",
        url: `/api/public/landing-pages/${SLUG}/submit`,
        payload: {
          formToken: t,
          fullName: `Rate Test ${attempt}`,
          phone: limitedPhone,
          consentEnquiry: true,
          consentMarketing: false,
        },
      });
      expect(okRes.statusCode).toBe(200);
    }
    const [rateRowCount] = await db
      .select({ cnt: count() })
      .from(publicSubmissionRateLimits)
      .where(eq(publicSubmissionRateLimits.phoneHmac, hmacPhone(`+91${limitedPhone}`)));
    expect(Number(rateRowCount?.cnt ?? 0)).toBe(3);

    const fourthRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/submit`,
      payload: {
        formToken: createFormToken({ slug: SLUG, nowMs: Date.now() - 5_000 }).token,
        fullName: "Rate Test 4",
        phone: limitedPhone,
        consentEnquiry: true,
        consentMarketing: false,
      },
    });
    expect(fourthRes.statusCode).toBe(429);
    expect(fourthRes.json().error.code).toBe("PHONE_RATE_LIMIT_EXCEEDED");
  });

  it("ignores spoofed X-Forwarded-For when TRUSTED_PROXY_HOPS=0, rejects foreign origin, and enforces per-IP rate limit", async () => {
    // Spoofed header check via DEMO endpoint
    const ipDiag = await app.inject({
      method: "GET",
      url: "/api/demo/client-ip",
      headers: { "x-forwarded-for": "203.0.113.42" },
    });
    expect(ipDiag.statusCode).toBe(200);
    expect(ipDiag.json().trustedProxyHops).toBe(0);
    expect(ipDiag.json().clientIp).toBe("127.0.0.1");

    // Foreign Origin blocked
    const foreignRes = await app.inject({
      method: "POST",
      url: `/api/public/landing-pages/${SLUG}/view`,
      headers: { origin: "https://evil.example.net" },
    });
    expect(foreignRes.statusCode).toBe(403);

    // Legal template endpoint works
    const legalRes = await app.inject({
      method: "GET",
      url: "/api/public/legal",
    });
    expect(legalRes.statusCode).toBe(200);
    expect(legalRes.json().legalNoticeLabel.toLowerCase()).toContain("template text");

    // Spam 30+ submits with varying spoofed X-Forwarded-For headers from same socket IP -> must hit 429
    let hit429 = false;
    for (let i = 0; i < 32; i += 1) {
      const r = await app.inject({
        method: "POST",
        url: `/api/public/landing-pages/${SLUG}/submit`,
        headers: { "x-forwarded-for": `198.51.100.${i + 1}` },
        payload: {
          formToken: createFormToken({ slug: SLUG, nowMs: Date.now() - 5_000 }).token,
          fullName: `Flood ${i}`,
          phone: `970000${String(1000 + i)}`,
          consentEnquiry: true,
          website: "bot-honeypot",
        },
      });
      if (r.statusCode === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
