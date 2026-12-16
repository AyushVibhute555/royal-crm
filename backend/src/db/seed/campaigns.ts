import type { LandingPageContent } from "../../modules/landing-pages/content-schema.js";
import type { Database } from "../client.js";
import {
  adSpendDaily,
  campaigns,
  creatives,
  landingPages,
} from "../schema/index.js";
import type { SeededProjectsResult } from "./projects.js";
import { DAY_MS, deterministicUuid, type SeedRng } from "./rng.js";

export interface SeededCampaignInfo {
  id: string;
  key: string;
  name: string;
  channel:
    | "meta"
    | "linkedin"
    | "google"
    | "offline"
    | "event"
    | "landing_page"
    | "whatsapp"
    | "referral";
  projectId: string | null;
  creativeIds: string[];
}

export interface SeededCampaignsResult {
  campaignsByKey: Map<string, SeededCampaignInfo>;
  landingPageIdsBySlug: Map<string, string>;
  publishedLandingPageIds: string[];
  campaignsCount: number;
  creativesCount: number;
  adSpendCount: number;
  landingPagesCount: number;
}

function buildSeedLandingContent(spec: {
  eyebrowEn: string;
  eyebrowKn: string;
  headlineEn: string;
  headlineKn: string;
  subheadlineEn: string;
  subheadlineKn: string;
  imageKey: LandingPageContent["hero"]["imageKey"];
  themeAccent: LandingPageContent["themeAccent"];
  defaultPriceInr: number;
  locationEn: string;
  locationKn: string;
  highlightsEn: [string, string, string];
  highlightsKn: [string, string, string];
}): LandingPageContent {
  return {
    themeAccent: spec.themeAccent,
    hero: {
      eyebrow: { en: spec.eyebrowEn, kn: spec.eyebrowKn },
      headline: { en: spec.headlineEn, kn: spec.headlineKn },
      subheadline: { en: spec.subheadlineEn, kn: spec.subheadlineKn },
      ctaLabel: {
        en: "Request Layout & Price Sheet",
        kn: "ನಕ್ಷೆ ಮತ್ತು ದರ ಪಟ್ಟಿ ಪಡೆಯಿರಿ",
      },
      imageKey: spec.imageKey,
    },
    emiDefaults: {
      enabled: true,
      defaultPriceInr: spec.defaultPriceInr,
      defaultDownPaymentPercent: 20,
      defaultInterestRatePct: 8.75,
      defaultTenureYears: 15,
    },
    formConfig: {
      title: {
        en: "Schedule a Guided Site Visit",
        kn: "ಸ್ಥಳ ಭೇಟಿಗಾಗಿ ನೋಂದಾಯಿಸಿ",
      },
      subtitle: {
        en: "Zero brokerage · Direct developer sales desk · Transparent documents",
        kn: "ಶೂನ್ಯ ದಲ್ಲಾಳಿ · ನೇರ ಡೆವಲಪರ್ ತಂಡ · ಪಾರದರ್ಶಕ ದಾಖಲೆಗಳು",
      },
      submitLabel: {
        en: "Get Brochure & Callback",
        kn: "ಬ್ರೋಷರ್ ಮತ್ತು ಕರೆ ಪಡೆಯಿರಿ",
      },
      thankYouTitle: {
        en: "Enquiry received — thank you!",
        kn: "ನಿಮ್ಮ ವಿಚಾರಣೆ ಸ್ವೀಕರಿಸಲಾಗಿದೆ — ಧನ್ಯವಾದಗಳು!",
      },
      thankYouMessage: {
        en: "Our Bengaluru & Karnataka advisory desk will call you within working hours with plot availability.",
        kn: "ನಮ್ಮ ಸಲಹಾ ತಂಡವು ಕೆಲಸದ ಸಮಯದಲ್ಲಿ ನಿಮಗೆ ಕರೆ ಮಾಡಿ ನಿವೇಶನ ಲಭ್ಯತೆಯನ್ನು ತಿಳಿಸುತ್ತದೆ.",
      },
    },
    kannadaReviewNote:
      "Needs native-speaker review before final print/external launch",
    sections: [
      {
        id: "highlights",
        type: "hero_highlights",
        heading: {
          en: "Why families and NRIs choose this layout",
          kn: "ಕುಟುಂಬಗಳು ಮತ್ತು ಅನಿವಾಸಿ ಭಾರತೀಯರು ಏಕೆ ಆಯ್ಕೆ ಮಾಡುತ್ತಾರೆ",
        },
        body: {
          en: spec.locationEn,
          kn: spec.locationKn,
        },
        items: [
          { en: spec.highlightsEn[0], kn: spec.highlightsKn[0] },
          { en: spec.highlightsEn[1], kn: spec.highlightsKn[1] },
          { en: spec.highlightsEn[2], kn: spec.highlightsKn[2] },
        ],
      },
      {
        id: "amenities",
        type: "amenities",
        heading: {
          en: "Infrastructure & Ready Utilities",
          kn: "ಮೂಲಸೌಕರ್ಯ ಮತ್ತು ಸಿದ್ಧ ಸೌಲಭ್ಯಗಳು",
        },
        body: {
          en: "Every plot includes demarcated boundaries, 40ft & 30ft concrete avenues, and water lines.",
          kn: "ಪ್ರತಿ ನಿವೇಶನಕ್ಕೂ ಗಡಿ ಗುರುತು, 40 ಮತ್ತು 30 ಅಡಿ ಕಾಂಕ್ರೀಟ್ ರಸ್ತೆಗಳು ಹಾಗೂ ನೀರಿನ ಸಂಪರ್ಕ ಇದೆ.",
        },
        items: [
          {
            en: "Underground power ducts & rainwater harvesting recharge pits",
            kn: "ಭೂಗತ ವಿದ್ಯುತ್ ಮಾರ್ಗ ಮತ್ತು ಮಳೆನೀರು ಕೊಯ್ಲು ವ್ಯವಸ್ಥೆ",
          },
          {
            en: "24/7 security gate with visitor check-in and avenue plantation",
            kn: "24/7 ಭದ್ರತಾ ಗೇಟ್ ಮತ್ತು ಹಸಿರು ಉದ್ಯಾನವನಗಳು",
          },
        ],
      },
    ],
  };
}

export async function seedCampaignsAndLandingPages(
  db: Database,
  orgId: string,
  projectsResult: SeededProjectsResult,
  rng: SeedRng,
  seedAnchor: Date,
): Promise<SeededCampaignsResult> {
  const specs = [
    {
      key: "meta-royal-greens",
      name: "Meta Lead Ads · Royal Greens Devanahalli",
      channel: "meta" as const,
      projectKey: "royal-greens",
      objective: "Lead Generation",
      budgetInr: 650000,
      localities: ["Devanahalli", "Yelahanka", "Hebbal"],
      dailySpendRange: [4800, 7400] as const,
      cplRange: [520, 790] as const,
      creatives: [
        {
          name: "Airport Corridor Drone Reel",
          format: "video",
          headline: "BIAAPA-Approved Plots 12 Mins from Airport",
          language: "en" as const,
        },
        {
          name: "Weekend Site Visit Carousel",
          format: "carousel",
          headline: "30×40 & 40×60 Plots Starting ₹50.4L",
          language: "en" as const,
        },
        {
          name: "Kannada Family Legacy Static",
          format: "image",
          headline: "ದೇವನಹಳ್ಳಿ ಹತ್ತಿರ RERA ನೋಂದಾಯಿತ ನಿವೇಶನಗಳು",
          language: "kn" as const,
        },
      ],
    },
    {
      key: "ctwa-bengaluru-plots",
      name: "Click-to-WhatsApp · Bengaluru Plots",
      channel: "whatsapp" as const,
      projectKey: "royal-greens",
      objective: "Messages",
      budgetInr: 320000,
      localities: [
        "Whitefield",
        "Marathahalli",
        "Sarjapur Road",
        "Electronic City",
      ],
      dailySpendRange: [2400, 3800] as const,
      cplRange: [240, 410] as const,
      creatives: [
        {
          name: "Instant Brochure on WhatsApp",
          format: "image",
          headline: "Get Layout Map & Price Sheet on WhatsApp",
          language: "en" as const,
        },
        {
          name: "Zero Brokerage Direct Developer",
          format: "image",
          headline: "Book Your Sunday Cab Visit in 30 Seconds",
          language: "en" as const,
        },
        {
          name: "Kannada WhatsApp Enquiry",
          format: "image",
          headline: "ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ಬ್ರೋಷರ್ ಮತ್ತು ದರ ಪಟ್ಟಿ ಪಡೆಯಿರಿ",
          language: "kn" as const,
        },
      ],
    },
    {
      key: "meta-mysuru-heritage",
      name: "Meta Lead Ads · Royal Heritage Mysuru",
      channel: "meta" as const,
      projectKey: "royal-heritage-layout",
      objective: "Lead Generation",
      budgetInr: 410000,
      localities: ["Mysuru", "Jayanagar", "Electronic City"],
      dailySpendRange: [3000, 4800] as const,
      cplRange: [420, 680] as const,
      creatives: [
        {
          name: "Mysuru Express Highway Angle",
          format: "image",
          headline: "Mysuru Plots Near Ring Road · RERA Registered",
          language: "en" as const,
        },
        {
          name: "Retirement & Second Home Video",
          format: "video",
          headline: "Calm Gated Community in Heritage Mysuru",
          language: "en" as const,
        },
        {
          name: "Kannada Mysuru Pride",
          format: "image",
          headline: "ಮೈಸೂರಿನಲ್ಲಿ ನಿಮ್ಮ ಕನಸಿನ ಮನೆಗೆ ಉತ್ತಮ ನಿವೇಶನ",
          language: "kn" as const,
        },
      ],
    },
    {
      key: "linkedin-nri-farms",
      name: "LinkedIn Lead Gen · NRI & Farm Estates",
      channel: "linkedin" as const,
      projectKey: "royal-farms",
      objective: "High-Net-Worth Leads",
      budgetInr: 540000,
      localities: ["Dubai", "Singapore", "USA", "Whitefield"],
      dailySpendRange: [3600, 5900] as const,
      cplRange: [1350, 2200] as const,
      creatives: [
        {
          name: "Managed 1-5 Acre Farmland Deck",
          format: "document",
          headline: "Managed Weekend Farm Estates Near Bandipur",
          language: "en" as const,
        },
        {
          name: "NRI Land Banking Whitepaper",
          format: "image",
          headline: "Clear-Title Karnataka Land Portfolio for NRIs",
          language: "en" as const,
        },
      ],
    },
    {
      key: "google-search-plots",
      name: "Google Search · Plots North Bengaluru & Gadag",
      channel: "google" as const,
      projectKey: "royal-meadows",
      objective: "Search Intent",
      budgetInr: 280000,
      localities: ["Hebbal", "Yelahanka", "Hubballi", "Hoskote"],
      dailySpendRange: [1800, 2900] as const,
      cplRange: [650, 980] as const,
      creatives: [],
    },
    {
      key: "landing-pages-organic",
      name: "Campaign Microsites & QR Traffic",
      channel: "landing_page" as const,
      projectKey: "royal-greens",
      objective: "Direct Conversions",
      budgetInr: 90000,
      localities: ["Bengaluru", "Mysuru"],
      dailySpendRange: [0, 0] as const,
      cplRange: [0, 0] as const,
      creatives: [],
    },
    {
      key: "property-expos",
      name: "Weekend Property Expos & Roadshows",
      channel: "event" as const,
      projectKey: "royal-heritage-layout",
      objective: "Event Registrations",
      budgetInr: 350000,
      localities: ["Bengaluru", "Mysuru", "Hubballi"],
      dailySpendRange: [0, 0] as const,
      cplRange: [0, 0] as const,
      creatives: [],
    },
    {
      key: "channel-referrals",
      name: "Existing Buyer Referrals",
      channel: "referral" as const,
      projectKey: "royal-greens",
      objective: "Referrals",
      budgetInr: 120000,
      localities: ["Bengaluru"],
      dailySpendRange: [0, 0] as const,
      cplRange: [0, 0] as const,
      creatives: [],
    },
  ];

  const campaignsByKey = new Map<string, SeededCampaignInfo>();
  const spendRows: (typeof adSpendDaily.$inferInsert)[] = [];
  let totalCreatives = 0;

  for (const spec of specs) {
    const campaignId = deterministicUuid(`campaign:${spec.key}`);
    const projectId =
      projectsResult.projectsByKey.get(spec.projectKey)?.id ?? null;

    await db.insert(campaigns).values({
      id: campaignId,
      orgId,
      projectId,
      name: spec.name,
      utmKey: spec.key,
      channel: spec.channel,
      objective: spec.objective,
      budgetInr: spec.budgetInr,
      targetLocalities: spec.localities,
      status: "active",
      externalCampaignId: `DEMO-CMP-${spec.key.toUpperCase()}`,
      startsAt: new Date(seedAnchor.getTime() - 90 * DAY_MS),
      endsAt: new Date(seedAnchor.getTime() + 30 * DAY_MS),
    });

    const creativeIds: string[] = [];
    for (let i = 0; i < spec.creatives.length; i += 1) {
      const c = spec.creatives[i]!;
      const creativeId = deterministicUuid(`creative:${spec.key}:${i + 1}`);
      creativeIds.push(creativeId);
      totalCreatives += 1;
      await db.insert(creatives).values({
        id: creativeId,
        orgId,
        campaignId,
        name: c.name,
        format: c.format,
        headline: c.headline,
        language: c.language,
        externalAdId: `DEMO-AD-${spec.key.toUpperCase()}-${i + 1}`,
      });
    }

    if (spec.dailySpendRange[1] > 0) {
      for (let d = 89; d >= 0; d -= 1) {
        const dayDate = new Date(seedAnchor.getTime() - d * DAY_MS);
        const dow = dayDate.getUTCDay();
        const isWeekend = dow === 0 || dow === 5 || dow === 6;
        const baseSpend = rng.int(
          spec.dailySpendRange[0],
          spec.dailySpendRange[1],
        );
        const spend = isWeekend ? Math.round(baseSpend * 1.25) : baseSpend;
        const impressions = Math.round(spend * rng.int(12, 22));
        const clicks = Math.max(
          1,
          Math.round(impressions * (0.015 + rng.next() * 0.02)),
        );
        const cpl = rng.int(spec.cplRange[0], spec.cplRange[1]);
        const reportedLeads = Math.max(0, Math.round(spend / cpl));

        // Maintain one deterministic creative per day bucket to avoid duplicate (campaign, creative, date)
        const pickedCreativeId =
          creativeIds.length > 0 ? rng.pick(creativeIds) : null;

        spendRows.push({
          id: deterministicUuid(`spend:${spec.key}:${d}`),
          orgId,
          campaignId,
          creativeId: pickedCreativeId,
          spendDate: dayDate.toISOString().slice(0, 10),
          spendPaise: spend * 100,
          source: "seed",
          impressions,
          clicks,
          reportedLeads,
        });
      }
    }

    campaignsByKey.set(spec.key, {
      id: campaignId,
      key: spec.key,
      name: spec.name,
      channel: spec.channel,
      projectId,
      creativeIds,
    });
  }

  for (let i = 0; i < spendRows.length; i += 200) {
    await db.insert(adSpendDaily).values(spendRows.slice(i, i + 200));
  }

  const lpDefs = [
    {
      slug: "royal-greens-devanahalli",
      title: "Royal Greens Devanahalli — Gated Plotted Community",
      template: "plotted_layout" as const,
      language: "en" as const,
      projectKey: "royal-greens",
      campaignKey: "meta-royal-greens",
      isPublished: true,
      content: buildSeedLandingContent({
        eyebrowEn: "North Bengaluru · Airport Growth Corridor",
        eyebrowKn: "ಉತ್ತರ ಬೆಂಗಳೂರು · ವಿಮಾನ ನಿಲ್ದಾಣ ಕಾರಿಡಾರ್",
        headlineEn: "BIAAPA-Approved Plots 12 Mins from Kempegowda Airport",
        headlineKn: "ಕೆಂಪೇಗೌಡ ವಿಮಾನ ನಿಲ್ದಾಣದಿಂದ 12 ನಿಮಿಷಗಳಲ್ಲಿ ಸಿದ್ಧ ನಿವೇಶನಗಳು",
        subheadlineEn:
          "30×40, 30×50 and 40×60 clear-title plots with underground power, rainwater recharge and club amenities.",
        subheadlineKn:
          "ಭೂಗತ ವಿದ್ಯುತ್, ಮಳೆನೀರು ಕೊಯ್ಲು ಮತ್ತು ಕ್ಲಬ್ ಸೌಲಭ್ಯಗಳೊಂದಿಗೆ 30×40 ಹಾಗೂ 40×60 ಸ್ಪಷ್ಟ ಹಕ್ಕುಪತ್ರ ನಿವೇಶನಗಳು.",
        imageKey: "hero-plotted-layout",
        themeAccent: "emerald",
        defaultPriceInr: 5040000,
        locationEn:
          "Located off NH-44 Devanahalli with quick access to KIADB Aerospace Park and upcoming suburban rail.",
        locationKn:
          "NH-44 ದೇವನಹಳ್ಳಿ ಸಮೀಪವಿದ್ದು ಏರೋಸ್ಪೇಸ್ ಪಾರ್ಕ್ ಹಾಗೂ ಸಬರ್ಬನ್ ರೈಲು ನಿಲ್ದಾಣಕ್ಕೆ ಸುಲಭ ಸಂಪರ್ಕ.",
        highlightsEn: [
          "RERA registered plotted development with immediate registration",
          "Ready 40ft & 30ft concrete roads and avenue landscaping",
          "Transparent bank-approved legal title packet shared on visit",
        ],
        highlightsKn: [
          "ತಕ್ಷಣದ ನೋಂದಣಿಗೆ ಸಿದ್ಧವಿರುವ RERA ನೋಂದಾಯಿತ ಬಡಾವಣೆ",
          "ಸಿದ್ಧ 40 ಅಡಿ ಮತ್ತು 30 ಅಡಿ ಕಾಂಕ್ರೀಟ್ ರಸ್ತೆಗಳು ಹಾಗೂ ಹಸಿರು ಉದ್ಯಾನಗಳು",
          "ಸ್ಥಳ ಭೇಟಿಯಲ್ಲೇ ಸಂಪೂರ್ಣ ಕಾನೂನು ದಾಖಲೆಗಳ ಪರಿಶೀಲನೆ",
        ],
      }),
    },
    {
      slug: "royal-farms-nri-estates",
      title: "Royal Farms Gundlupet — Managed Weekend Farm Estates",
      template: "farm_land" as const,
      language: "en" as const,
      projectKey: "royal-farms",
      campaignKey: "linkedin-nri-farms",
      isPublished: true,
      content: buildSeedLandingContent({
        eyebrowEn: "Bandipur Corridor · Gundlupet Highlands",
        eyebrowKn: "ಬಂಡೀಪುರ ಕಾರಿಡಾರ್ · ಗುಂಡ್ಲುಪೇಟೆ ಹಸಿರು ವಲಯ",
        headlineEn: "1 to 5 Acre Managed Farmland with Drip Irrigation",
        headlineKn: "ಹನಿ ನೀರಾವರಿ ಸೌಲಭ್ಯದೊಂದಿಗೆ 1 ರಿಂದ 5 ಎಕರೆ ನಿರ್ವಹಿತ ಕೃಷಿ ಭೂಮಿ",
        subheadlineEn:
          "Peaceful weekend retreat parcels surrounded by fruit orchards, solar fencing and dedicated caretaker support.",
        subheadlineKn:
          "ಹಣ್ಣಿನ ತೋಟಗಳು, ಸೋಲಾರ್ ಬೇಲಿ ಮತ್ತು ಕೇರ್‌ಟೇಕರ್ ಸೇವೆಯೊಂದಿಗೆ ಶಾಂತಿಯುತ ವಾರಾಂತ್ಯದ ಕೃಷಿ ಭೂಮಿ.",
        imageKey: "hero-farm-land",
        themeAccent: "amber",
        defaultPriceInr: 8058600,
        locationEn:
          "Easy weekend drive from Mysuru and Bengaluru via NH-766 towards serene coffee & forest foothills.",
        locationKn:
          "ಮೈಸೂರು ಮತ್ತು ಬೆಂಗಳೂರಿನಿಂದ NH-766 ಮೂಲಕ ಸುಲಭ ವಾರಾಂತ್ಯದ ಪ್ರಯಾಣ.",
        highlightsEn: [
          "Managed drip irrigation & indigenous timber/mango plantations",
          "Fenced agricultural parcels eligible under Karnataka land norms",
          "Solar perimeter lighting and weekend guest pavilion",
        ],
        highlightsKn: [
          "ನಿರ್ವಹಿತ ಹನಿ ನೀರಾವರಿ ಮತ್ತು ಮಾವು ಹಾಗೂ ಮರದ ತೋಪುಗಳು",
          "ಕರ್ನಾಟಕ ಭೂ ಕಾಯ್ದೆಗೆ ಅನುಗುಣವಾದ ಬೇಲಿ ಹಾಕಿದ ಕೃಷಿ ನಿವೇಶನಗಳು",
          "ಸೋಲಾರ್ ದೀಪಗಳು ಮತ್ತು ವಾರಾಂತ್ಯದ ಅತಿಥಿ ಗೃಹ ಸೌಲಭ್ಯ",
        ],
      }),
    },
    {
      slug: "royal-heritage-mysuru",
      title: "Royal Heritage Layout — Mysuru Plots",
      template: "nri_investor" as const,
      language: "kn" as const,
      projectKey: "royal-heritage-layout",
      campaignKey: "meta-mysuru-heritage",
      isPublished: true,
      content: buildSeedLandingContent({
        eyebrowEn: "Mysuru Hunsur Road · Express Corridor",
        eyebrowKn: "ಮೈಸೂರು ಹುಣಸೂರು ರಸ್ತೆ · ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಕಾರಿಡಾರ್",
        headlineEn: "Legacy Residential Plots in Calm Heritage Mysuru",
        headlineKn: "ಶಾಂತ ಮೈಸೂರಿನಲ್ಲಿ ನಿಮ್ಮ ಕುಟುಂಬದ ಕನಸಿನ ನಿವೇಶನಗಳು",
        subheadlineEn:
          "Ideal for Mysuru families, retirees and NRI investors seeking clean air and steady long-term appreciation.",
        subheadlineKn:
          "ಮೈಸೂರು ಕುಟುಂಬಗಳು, ನಿವೃತ್ತರು ಮತ್ತು ಅನಿವಾಸಿ ಭಾರತೀಯ ಹೂಡಿಕೆದಾರರಿಗೆ ಉತ್ತಮ ಆಯ್ಕೆ.",
        imageKey: "hero-nri-investor",
        themeAccent: "slate",
        defaultPriceInr: 3420000,
        locationEn:
          "Close to Outer Ring Road, reputed hospitals, university campus and the Bengaluru-Mysuru Expressway.",
        locationKn:
          "ರಿಂಗ್ ರೋಡ್, ಪ್ರಮುಖ ಆಸ್ಪತ್ರೆಗಳು ಮತ್ತು ಬೆಂಗಳೂರು-ಮೈಸೂರು ಎಕ್ಸ್‌ಪ್ರೆಸ್‌ವೇಗೆ ಸಮೀಪ.",
        highlightsEn: [
          "Dedicated NRI video walk-through and POA guidance",
          "Children's play parks, elder walking loop & overhead tank",
          "Ready-to-construct gated residential layout",
        ],
        highlightsKn: [
          "ಅನಿವಾಸಿ ಭಾರತೀಯರಿಗಾಗಿ ವೀಡಿಯೊ ಸ್ಥಳ ಪರಿಶೀಲನೆ ಮತ್ತು POA ಮಾರ್ಗದರ್ಶನ",
          "ಮಕ್ಕಳ ಆಟದ ಉದ್ಯಾನ, ವಾಕಿಂಗ್ ಟ್ರ್ಯಾಕ್ ಮತ್ತು ನೀರಿನ ಟ್ಯಾಂಕ್",
          "ತಕ್ಷಣ ಮನೆ ನಿರ್ಮಾಣಕ್ಕೆ ಸಿದ್ಧವಾದ ಗೇಟೆಡ್ ಬಡಾವಣೆ",
        ],
      }),
    },
    {
      slug: "royal-meadows-gadag",
      title: "Royal Meadows Gadag — Hubballi Highway Plots",
      template: "plotted_layout" as const,
      language: "en" as const,
      projectKey: "royal-meadows",
      campaignKey: "google-search-plots",
      isPublished: true,
      content: buildSeedLandingContent({
        eyebrowEn: "North Karnataka · Gadag – Hubballi Highway",
        eyebrowKn: "ಉತ್ತರ ಕರ್ನಾಟಕ · ಗದಗ – ಹುಬ್ಬಳ್ಳಿ ಹೆದ್ದಾರಿ",
        headlineEn: "Clear-Title Plots in Fast-Growing Gadag Enclave",
        headlineKn: "ವೇಗವಾಗಿ ಬೆಳೆಯುತ್ತಿರುವ ಗದಗಿನಲ್ಲಿ ಸ್ಪಷ್ಟ ಹಕ್ಕುಪತ್ರ ನಿವೇಶನಗಳು",
        subheadlineEn:
          "Wide paved avenues, green corner parks and bank loan eligibility starting ₹17.4 Lakhs.",
        subheadlineKn:
          "₹17.4 ಲಕ್ಷದಿಂದ ಪ್ರಾರಂಭವಾಗುವ ಅಗಲವಾದ ರಸ್ತೆಗಳು ಮತ್ತು ಬ್ಯಾಂಕ್ ಸಾಲ ಸೌಲಭ್ಯವಿರುವ ನಿವೇಶನಗಳು.",
        imageKey: "plot-masterplan",
        themeAccent: "emerald",
        defaultPriceInr: 1740000,
        locationEn:
          "Direct frontage connectivity toward Hubballi Airport, educational hubs and Gadag town centre.",
        locationKn:
          "ಹುಬ್ಬಳ್ಳಿ ವಿಮಾನ ನಿಲ್ದಾಣ ಮತ್ತು ಗದಗ ನಗರ ಕೇಂದ್ರಕ್ಕೆ ನೇರ ಸಂಪರ್ಕ.",
        highlightsEn: [
          "Low entry ticket starting ₹17.4L with flexible phased schedule",
          "Clear 9/11 & RERA compliance for fast bank home-plot loans",
          "24m park buffer and dedicated civic amenity corners",
        ],
        highlightsKn: [
          "₹17.4 ಲಕ್ಷದಿಂದ ಸುಲಭ ಹಂತಗಳ ಪಾವತಿ ಯೋಜನೆ",
          "ತ್ವರಿತ ಬ್ಯಾಂಕ್ ಸಾಲಕ್ಕೆ RERA ಮತ್ತು 9/11 ದಾಖಲೆಗಳು",
          "ಹಸಿರು ಉದ್ಯಾನವನ ಮತ್ತು ನಾಗರಿಕ ಸೌಲಭ್ಯ ವಲಯಗಳು",
        ],
      }),
    },
    {
      slug: "royal-greens-nri-vip-draft",
      title: "Royal Greens Phase 2 VIP NRI Preview (Draft)",
      template: "nri_investor" as const,
      language: "en" as const,
      projectKey: "royal-greens",
      campaignKey: "landing-pages-organic",
      isPublished: false,
      content: buildSeedLandingContent({
        eyebrowEn: "Draft Preview · Phase 2 Corner Plots",
        eyebrowKn: "ಕರಡು ಪೂರ್ವವೀಕ್ಷಣೆ · ಹಂತ 2 ಕಾರ್ನರ್ ನಿವೇಶನಗಳು",
        headlineEn: "Upcoming Phase 2 Corner & East-Facing Inventory",
        headlineKn: "ಮುಂಬರುವ ಹಂತ 2 ಕಾರ್ನರ್ ಮತ್ತು ಪೂರ್ವಾಭಿಮುಖ ನಿವೇಶನಗಳು",
        subheadlineEn:
          "Internal marketing draft awaiting RERA addendum sign-off before public launch.",
        subheadlineKn:
          "ಸಾರ್ವಜನಿಕ ಬಿಡುಗಡೆಗೆ ಮುನ್ನ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯುತ್ತಿರುವ ಆಂತರಿಕ ಕರಡು ಪುಟ.",
        imageKey: "nri-desk",
        themeAccent: "slate",
        defaultPriceInr: 6200000,
        locationEn: "Devanahalli Phase 2 enclave adjoining landscaped park.",
        locationKn: "ದೇವನಹಳ್ಳಿ ಹಂತ 2 ಉದ್ಯಾನವನದ ಪಕ್ಕದ ಬಡಾವಣೆ.",
        highlightsEn: [
          "Corner plot priority waitlist for existing Royal CRM families",
          "Draft copy under legal & RERA checklist review",
          "Unpublished internally until Marketing publishes",
        ],
        highlightsKn: [
          "ಹಾಲಿ ಗ್ರಾಹಕರಿಗೆ ಕಾರ್ನರ್ ನಿವೇಶನ ಆದ್ಯತೆ ಪಟ್ಟಿ",
          "ಕಾನೂನು ಮತ್ತು RERA ಪರಿಶೀಲನೆಯಲ್ಲಿರುವ ಕರಡು ಪ್ರತಿ",
          "ಪ್ರಕಟಿಸುವವರೆಗೆ ಸಾರ್ವಜನಿಕರಿಗೆ ಲಭ್ಯವಿರುವುದಿಲ್ಲ",
        ],
      }),
    },
  ];

  const landingPageIdsBySlug = new Map<string, string>();
  const publishedLandingPageIds: string[] = [];

  for (const lp of lpDefs) {
    const id = deterministicUuid(`lp:${lp.slug}`);
    landingPageIdsBySlug.set(lp.slug, id);
    if (lp.isPublished) {
      publishedLandingPageIds.push(id);
    }
    const publishedAt = lp.isPublished
      ? new Date(seedAnchor.getTime() - 45 * DAY_MS)
      : null;

    await db.insert(landingPages).values({
      id,
      orgId,
      campaignId: campaignsByKey.get(lp.campaignKey)?.id ?? null,
      projectId: projectsResult.projectsByKey.get(lp.projectKey)?.id ?? null,
      slug: lp.slug,
      title: lp.title,
      publishedTitle: lp.isPublished ? lp.title : null,
      template: lp.template,
      language: lp.language,
      contentJson: lp.content,
      publishedContentJson: lp.isPublished ? lp.content : null,
      viewsCount: 0,
      submissionsCount: 0,
      isPublished: lp.isPublished,
      publishedAt,
      unpublishedAt: null,
    });
  }

  return {
    campaignsByKey,
    landingPageIdsBySlug,
    publishedLandingPageIds,
    campaignsCount: specs.length,
    creativesCount: totalCreatives,
    adSpendCount: spendRows.length,
    landingPagesCount: lpDefs.length,
  };
}
