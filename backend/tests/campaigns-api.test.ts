import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  adSpendDaily,
  campaigns,
  landingPages,
  leads,
  projects,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";
import {
  buildUtmUrl,
  paiseToRupeesRounded,
  parseRupeesToPaise,
} from "../src/modules/campaigns/utm-builder.js";
import {
  MAX_LANDING_CONTENT_BYTES,
  landingPageContentSchema,
  type LandingPageContent,
} from "../src/modules/landing-pages/content-schema.js";
import { validateLandingSlug } from "../src/modules/landing-pages/slug-policy.js";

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

function makeSampleContent(headline = "Weekend Plots Near Airport"): LandingPageContent {
  return {
    themeAccent: "emerald" as const,
    hero: {
      eyebrow: { en: "North Bengaluru", kn: "ಉತ್ತರ ಬೆಂಗಳೂರು" },
      headline: { en: headline, kn: "ವಿಮಾನ ನಿಲ್ದಾಣದ ಸಮೀಪ ನಿವೇಶನಗಳು" },
      subheadline: { en: "Ready infrastructure plots", kn: "ಸಿದ್ಧ ಮೂಲಸೌಕರ್ಯ ನಿವೇಶನಗಳು" },
      ctaLabel: { en: "Request Call Back", kn: "ಕರೆ ಪಡೆಯಿರಿ" },
      imageKey: "hero-plotted-layout" as const,
    },
    emiDefaults: {
      enabled: true,
      defaultPriceInr: 4500000,
      defaultDownPaymentPercent: 20,
      defaultInterestRatePct: 8.75,
      defaultTenureYears: 15,
    },
    formConfig: {
      title: { en: "Book Site Visit", kn: "ಸ್ಥಳ ಭೇಟಿ ಕಾಯ್ದಿರಿಸಿ" },
      subtitle: { en: "Zero brokerage", kn: "ಶೂನ್ಯ ದಲ್ಲಾಳಿ" },
      submitLabel: { en: "Submit Enquiry", kn: "ಸಲ್ಲಿಸಿ" },
      thankYouTitle: { en: "Thank you", kn: "ಧನ್ಯವಾದಗಳು" },
      thankYouMessage: { en: "We will call soon.", kn: "ಶೀಘ್ರದಲ್ಲೇ ಕರೆ ಮಾಡುತ್ತೇವೆ." },
    },
    kannadaReviewNote: "Needs native-speaker review",
    sections: [
      {
        id: "sec-1",
        type: "hero_highlights" as const,
        heading: { en: "Key Highlights", kn: "ಮುಖ್ಯಾಂಶಗಳು" },
        body: { en: "RERA approved clear title.", kn: "RERA ಅನುಮೋದಿತ ಸ್ಪಷ್ಟ ಹಕ್ಕುಪತ್ರ." },
        items: [{ en: "40ft concrete roads", kn: "40 ಅಡಿ ಕಾಂಕ್ರೀಟ್ ರಸ್ತೆಗಳು" }],
      },
    ],
  };
}

describe("M4a Unit: UTM builder, slugs, paise conversion & structured landing content", () => {
  it("builds deterministic UTM links and strips control chars", () => {
    const url = buildUtmUrl({
      baseUrl: "https://royalcrm.example.com/lp/royal-greens-devanahalli",
      utmSource: "qr\n\r",
      utmMedium: "standee",
      utmCampaign: "meta-royal-greens",
      utmContent: "banner_a",
    });
    expect(url).toContain("utm_source=qr");
    expect(url).toContain("utm_medium=standee");
    expect(url).toContain("utm_campaign=meta-royal-greens");
    expect(url).toContain("utm_content=banner_a");
  });

  it("enforces slug rules and reserved blocklist", () => {
    expect(validateLandingSlug("ab").valid).toBe(false);
    expect(validateLandingSlug("api").valid).toBe(false);
    expect(validateLandingSlug("privacy").valid).toBe(false);
    expect(validateLandingSlug("Bad_Slug").valid).toBe(false);
    expect(validateLandingSlug("royal--greens").valid).toBe(false);
    expect(validateLandingSlug("royal-greens-east-2026").valid).toBe(true);
  });

  it("converts rupee strings to exact integer paise and rejects >2 decimals", () => {
    expect(parseRupeesToPaise("1250.50")).toBe(125050);
    expect(parseRupeesToPaise("5000")).toBe(500000);
    expect(() => parseRupeesToPaise("10.555")).toThrow();
    expect(() => parseRupeesToPaise("-10")).toThrow();
    expect(paiseToRupeesRounded(125050)).toBe(1251);
  });

  it("rejects raw HTML tags, javascript URIs, >12 sections and >64KB JSON", () => {
    const htmlInjected = makeSampleContent("<script>alert(1)</script>");
    expect(landingPageContentSchema.safeParse(htmlInjected).success).toBe(false);

    const badLink = makeSampleContent();
    (badLink.hero as { ctaSecondaryHref?: string }).ctaSecondaryHref =
      "javascript:alert(1)";
    expect(landingPageContentSchema.safeParse(badLink).success).toBe(false);

    const validWithWa = makeSampleContent();
    (validWithWa.hero as { ctaSecondaryHref?: string }).ctaSecondaryHref =
      "https://wa.me/918040009000";
    expect(landingPageContentSchema.safeParse(validWithWa).success).toBe(true);

    const tooManySections = makeSampleContent();
    tooManySections.sections = Array.from({ length: 13 }, (_, i) => ({
      id: `s-${i}`,
      type: "amenities" as const,
      heading: { en: `H${i}`, kn: `ಶೀರ್ಷಿಕೆ ${i}` },
      body: { en: "Body", kn: "ವಿವರ" },
      items: [{ en: "Item", kn: "ಅಂಶ" }],
    }));
    expect(landingPageContentSchema.safeParse(tooManySections).success).toBe(false);

    const oversized = makeSampleContent("A".repeat(400));
    oversized.sections = Array.from({ length: 12 }, (_, i) => ({
      id: `big-${i}`,
      type: "amenities" as const,
      heading: { en: "X".repeat(380), kn: "ಕ".repeat(380) },
      body: { en: "B".repeat(780), kn: "ಬ".repeat(780) },
      items: Array.from({ length: 8 }, () => ({
        en: "I".repeat(380),
        kn: "ಅ".repeat(380),
      })),
    }));
    expect(Buffer.byteLength(JSON.stringify(oversized), "utf8")).toBeGreaterThan(
      MAX_LANDING_CONTENT_BYTES,
    );
    expect(landingPageContentSchema.safeParse(oversized).success).toBe(false);
  });
});

describe("M4a Integration: Campaigns, Ad Spend CSV, Landing Pages Lifecycle & Permissions", () => {
  let app: FastifyInstance;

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

  it("allows Marketing performance aggregates & blocks Marketing from /api/leads; blocks Agent from campaigns/landing-pages", async () => {
    const marketingCookie = await signInAsRole(app, "marketing");
    const agentCookie = await signInAsRole(app, "agent");

    const perfRes = await app.inject({
      method: "GET",
      url: "/api/campaigns/performance",
      headers: { cookie: marketingCookie },
    });
    expect(perfRes.statusCode).toBe(200);
    const perfBody = perfRes.json();
    expect(perfBody.byCampaign.length).toBeGreaterThanOrEqual(8);
    expect(JSON.stringify(perfBody)).not.toContain("primaryPhoneE164");
    expect(perfBody.totals.spendPaise).toBeGreaterThan(0);

    // Zero-denominator campaigns yield null CPL / CPQL / CPV / CPB
    const organic = perfBody.byCampaign.find(
      (c: { utmKey: string }) => c.utmKey === "landing-pages-organic",
    );
    expect(organic.spendPaise).toBe(0);
    expect(organic.cpbPaise).toBeNull();

    const leadsRes = await app.inject({
      method: "GET",
      url: "/api/leads",
      headers: { cookie: marketingCookie },
    });
    expect(leadsRes.statusCode).toBe(403);

    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/campaigns",
          headers: { cookie: agentCookie },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/landing-pages",
          headers: { cookie: agentCookie },
        })
      ).statusCode,
    ).toBe(403);
  });

  it("imports ad spend CSV idempotently in paise, exports CSV-injection-safe error report, and supports DEMO sync mock", async () => {
    const marketingCookie = await signInAsRole(app, "marketing");

    const csvText = [
      "\uFEFFdate,campaign_utm_key,creative_name,impressions,clicks,spend_inr",
      "2026-12-01,meta-royal-greens,Airport Corridor Drone Reel,12000,310,4500.75",
      "2026-12-01,nonexistent-key,,100,2,250.00",
      "2026-12-01,=HYPERLINK(bad),,100,2,invalid_amt",
    ].join("\r\n");

    const boundary = "----royalcrmBoundaryM4a";
    const multipartBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="spend.csv"',
      "Content-Type: text/csv",
      "",
      csvText,
      `--${boundary}--`,
      "",
    ].join("\r\n");

    const previewRes = await app.inject({
      method: "POST",
      url: "/api/campaigns/ad-spend/import/preview",
      headers: {
        cookie: marketingCookie,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartBody,
    });
    expect(previewRes.statusCode).toBe(200);
    const previewJson = previewRes.json();
    expect(previewJson.validRowsCount).toBe(1);
    expect(previewJson.errorRowsCount).toBe(2);
    expect(previewJson.errorCsv).toContain("'=HYPERLINK(bad)");

    // Confirm import twice -> idempotent upsert on (campaign, creative, date)
    for (let i = 0; i < 2; i += 1) {
      const confirmRes = await app.inject({
        method: "POST",
        url: "/api/campaigns/ad-spend/import/confirm",
        headers: { cookie: marketingCookie },
        payload: {
          filename: "spend.csv",
          rows: previewJson.validRows,
        },
      });
      expect(confirmRes.statusCode).toBe(200);
      expect(confirmRes.json().upsertedCount).toBe(1);
    }

    const db = getDb();
    const [camp] = await db
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(eq(campaigns.utmKey, "meta-royal-greens"))
      .limit(1);
    const matchingRows = await db
      .select()
      .from(adSpendDaily)
      .where(
        and(
          eq(adSpendDaily.campaignId, camp!.id),
          eq(adSpendDaily.spendDate, "2026-12-01"),
          eq(adSpendDaily.spendPaise, 450075),
        ),
      );
    expect(matchingRows.length).toBe(1);

    const mockSync = await app.inject({
      method: "POST",
      url: "/api/campaigns/ad-spend/sync-mock",
      headers: { cookie: marketingCookie },
    });
    expect(mockSync.statusCode).toBe(200);
    expect(mockSync.json().label).toBe("Simulated");
  });

  it("enforces draft vs published isolation, RERA publish guard, and unpublish 404", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const [rg] = await db
      .select()
      .from(projects)
      .where(eq(projects.slug, "royal-greens"))
      .limit(1);

    // Temporarily create a RERA-registered project WITHOUT reraNumber to test guard cleanly
    const [unnumberedProj] = await db
      .insert(projects)
      .values({
        orgId: rg!.orgId,
        name: "RERA Pending Layout",
        slug: "rera-pending-test",
        city: "Bengaluru",
        locality: "Hoskote",
        projectType: "plotted_layout",
        reraStatus: "registered",
        reraNumber: null,
      })
      .returning();

    const createDraftRes = await app.inject({
      method: "POST",
      url: "/api/landing-pages",
      headers: { cookie: ownerCookie },
      payload: {
        slug: "hoskote-guard-test",
        title: "Hoskote Draft v1",
        template: "plotted_layout",
        language: "en",
        projectId: unnumberedProj!.id,
        contentJson: makeSampleContent("Draft Headline One"),
      },
    });
    expect(createDraftRes.statusCode).toBe(201);
    const createdId = createDraftRes.json().id as string;

    // Public route must return 404 for draft, while authenticated preview succeeds
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/public/landing-pages/hoskote-guard-test",
        })
      ).statusCode,
    ).toBe(404);

    const previewRes = await app.inject({
      method: "GET",
      url: `/api/landing-pages/${createdId}/preview`,
      headers: { cookie: ownerCookie },
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json().content.hero.headline.en).toBe("Draft Headline One");

    // RERA guard blocks publish when project has no RERA number
    const blockedPub = await app.inject({
      method: "POST",
      url: `/api/landing-pages/${createdId}/publish`,
      headers: { cookie: ownerCookie },
    });
    expect(blockedPub.statusCode).toBe(422);

    // Fix project RERA number & publish
    await db
      .update(projects)
      .set({ reraNumber: "PRM/KA/RERA/TEST/999" })
      .where(eq(projects.id, unnumberedProj!.id));

    const pubRes = await app.inject({
      method: "POST",
      url: `/api/landing-pages/${createdId}/publish`,
      headers: { cookie: ownerCookie },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().isPublished).toBe(true);

    const publicLive1 = await app.inject({
      method: "GET",
      url: "/api/public/landing-pages/hoskote-guard-test",
    });
    expect(publicLive1.statusCode).toBe(200);
    expect(publicLive1.headers["cache-control"]).toContain("max-age=60");
    expect(publicLive1.json().content.hero.headline.en).toBe(
      "Draft Headline One",
    );

    // Edit draft WITHOUT publishing -> public page must still show Headline One
    const patchDraft = await app.inject({
      method: "PATCH",
      url: `/api/landing-pages/${createdId}`,
      headers: { cookie: ownerCookie },
      payload: {
        title: "Hoskote Draft v2",
        contentJson: makeSampleContent("Draft Headline Two Unpublished"),
      },
    });
    expect(patchDraft.statusCode).toBe(200);

    const publicStillV1 = await app.inject({
      method: "GET",
      url: "/api/public/landing-pages/hoskote-guard-test",
    });
    expect(publicStillV1.json().content.hero.headline.en).toBe(
      "Draft Headline One",
    );

    // Unpublish reverts public route to 404
    const unpub = await app.inject({
      method: "POST",
      url: `/api/landing-pages/${createdId}/unpublish`,
      headers: { cookie: ownerCookie },
    });
    expect(unpub.statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/public/landing-pages/hoskote-guard-test",
        })
      ).statusCode,
    ).toBe(404);

    // Cleanup test rows
    await db.delete(landingPages).where(eq(landingPages.id, createdId));
    await db.delete(projects).where(eq(projects.id, unnumberedProj!.id));
  });

  it("scopes /api/leads/since and unassigned filter strictly by role", async () => {
    const ownerCookie = await signInAsRole(app, "owner_admin");
    const agentCookie = await signInAsRole(app, "agent");
    const marketingCookie = await signInAsRole(app, "marketing");

    const pastIso = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const ownerSince = await app.inject({
      method: "GET",
      url: `/api/leads/since?ts=${encodeURIComponent(pastIso)}`,
      headers: { cookie: ownerCookie },
    });
    expect(ownerSince.statusCode).toBe(200);
    expect(ownerSince.json().count).toBeGreaterThanOrEqual(480);

    const agentSince = await app.inject({
      method: "GET",
      url: `/api/leads/since?ts=${encodeURIComponent(pastIso)}`,
      headers: { cookie: agentCookie },
    });
    expect(agentSince.statusCode).toBe(200);
    expect(agentSince.json().count).toBeLessThan(ownerSince.json().count);

    expect(
      (
        await app.inject({
          method: "GET",
          url: `/api/leads/since?ts=${encodeURIComponent(pastIso)}`,
          headers: { cookie: marketingCookie },
        })
      ).statusCode,
    ).toBe(403);

    // Agent querying unassigned leads gets zero records
    const agentUnassigned = await app.inject({
      method: "GET",
      url: "/api/leads?unassigned=true",
      headers: { cookie: agentCookie },
    });
    expect(agentUnassigned.statusCode).toBe(200);
    expect(agentUnassigned.json().total).toBe(0);

    // Confirm most recent seeded lead exists
    const db = getDb();
    const [latest] = await db
      .select({ id: leads.id })
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(1);
    expect(latest?.id).toBeTruthy();
  });
});
