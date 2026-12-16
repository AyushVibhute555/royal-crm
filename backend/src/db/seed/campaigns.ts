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
      budgetInr: "650000",
      localities: ["Devanahalli", "Yelahanka", "Hebbal"],
      dailySpendRange: [4800, 7400] as const,
      cplRange: [520, 790] as const,
      creatives: [
        { name: "Airport Corridor Drone Reel", format: "video", headline: "BIAAPA-Approved Plots 12 Mins from Airport", language: "en" as const },
        { name: "Weekend Site Visit Carousel", format: "carousel", headline: "30×40 & 40×60 Plots Starting ₹50.4L", language: "en" as const },
        { name: "Kannada Family Legacy Static", format: "image", headline: "ದೇವನಹಳ್ಳಿ ಹತ್ತಿರ RERA ನೋಂದಾಯಿತ ನಿವೇಶನಗಳು", language: "kn" as const },
      ],
    },
    {
      key: "ctwa-bengaluru-plots",
      name: "Click-to-WhatsApp · Bengaluru Plots",
      channel: "whatsapp" as const,
      projectKey: "royal-greens",
      objective: "Messages",
      budgetInr: "320000",
      localities: ["Whitefield", "Marathahalli", "Sarjapur Road", "Electronic City"],
      dailySpendRange: [2400, 3800] as const,
      cplRange: [240, 410] as const,
      creatives: [
        { name: "Instant Brochure on WhatsApp", format: "image", headline: "Get Layout Map & Price Sheet on WhatsApp", language: "en" as const },
        { name: "Zero Brokerage Direct Developer", format: "image", headline: "Book Your Sunday Cab Visit in 30 Seconds", language: "en" as const },
        { name: "Kannada WhatsApp Enquiry", format: "image", headline: "ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ಬ್ರೋಷರ್ ಮತ್ತು ದರ ಪಟ್ಟಿ ಪಡೆಯಿರಿ", language: "kn" as const },
      ],
    },
    {
      key: "meta-mysuru-heritage",
      name: "Meta Lead Ads · Royal Heritage Mysuru",
      channel: "meta" as const,
      projectKey: "royal-heritage-layout",
      objective: "Lead Generation",
      budgetInr: "410000",
      localities: ["Mysuru", "Jayanagar", "Electronic City"],
      dailySpendRange: [3000, 4800] as const,
      cplRange: [420, 680] as const,
      creatives: [
        { name: "Mysuru Express Highway Angle", format: "image", headline: "Mysuru Plots Near Ring Road · RERA Registered", language: "en" as const },
        { name: "Retirement & Second Home Video", format: "video", headline: "Calm Gated Community in Heritage Mysuru", language: "en" as const },
        { name: "Kannada Mysuru Pride", format: "image", headline: "ಮೈಸೂರಿನಲ್ಲಿ ನಿಮ್ಮ ಕನಸಿನ ಮನೆಗೆ ಉತ್ತಮ ನಿವೇಶನ", language: "kn" as const },
      ],
    },
    {
      key: "linkedin-nri-farms",
      name: "LinkedIn Lead Gen · NRI & Farm Estates",
      channel: "linkedin" as const,
      projectKey: "royal-farms",
      objective: "High-Net-Worth Leads",
      budgetInr: "540000",
      localities: ["Dubai", "Singapore", "USA", "Whitefield"],
      dailySpendRange: [3600, 5900] as const,
      cplRange: [1350, 2200] as const,
      creatives: [
        { name: "Managed 1-5 Acre Farmland Deck", format: "document", headline: "Managed Weekend Farm Estates Near Bandipur", language: "en" as const },
        { name: "NRI Land Banking Whitepaper", format: "image", headline: "Clear-Title Karnataka Land Portfolio for NRIs", language: "en" as const },
      ],
    },
    {
      key: "google-search-plots",
      name: "Google Search · Plots North Bengaluru & Gadag",
      channel: "google" as const,
      projectKey: "royal-meadows",
      objective: "Search Intent",
      budgetInr: "280000",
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
      budgetInr: "90000",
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
      budgetInr: "350000",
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
      budgetInr: "120000",
      localities: ["Bengaluru"],
      dailySpendRange: [0, 0] as const,
      cplRange: [0, 0] as const,
      creatives: [],
    },
  ];

  const campaignsByKey = new Map<string, SeededCampaignInfo>();
  const spendRows: (typeof adSpendDaily.$inferInsert)[] = [];

  for (const spec of specs) {
    const campaignId = deterministicUuid(`campaign:${spec.key}`);
    const projectId =
      projectsResult.projectsByKey.get(spec.projectKey)?.id ?? null;

    await db.insert(campaigns).values({
      id: campaignId,
      orgId,
      projectId,
      name: spec.name,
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
        const baseSpend = rng.int(spec.dailySpendRange[0], spec.dailySpendRange[1]);
        const spend = isWeekend ? Math.round(baseSpend * 1.25) : baseSpend;
        const impressions = Math.round(spend * rng.int(12, 22));
        const clicks = Math.max(1, Math.round(impressions * (0.015 + rng.next() * 0.02)));
        const cpl = rng.int(spec.cplRange[0], spec.cplRange[1]);
        const reportedLeads = Math.max(0, Math.round(spend / cpl));

        spendRows.push({
          id: deterministicUuid(`spend:${spec.key}:${d}`),
          orgId,
          campaignId,
          creativeId: creativeIds.length > 0 ? rng.pick(creativeIds) : null,
          spendDate: dayDate.toISOString().slice(0, 10),
          spendInr: spend.toFixed(2),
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
      viewsCount: 4120,
      submissionsCount: 148,
    },
    {
      slug: "royal-farms-nri-estates",
      title: "Royal Farms Gundlupet — Managed Weekend Farm Estates",
      template: "farm_land" as const,
      language: "en" as const,
      projectKey: "royal-farms",
      campaignKey: "linkedin-nri-farms",
      viewsCount: 1640,
      submissionsCount: 64,
    },
    {
      slug: "royal-heritage-mysuru",
      title: "Royal Heritage Layout — Mysuru Plots",
      template: "nri_investor" as const,
      language: "kn" as const,
      projectKey: "royal-heritage-layout",
      campaignKey: "meta-mysuru-heritage",
      viewsCount: 2890,
      submissionsCount: 112,
    },
  ];

  const landingPageIdsBySlug = new Map<string, string>();
  for (const lp of lpDefs) {
    const id = deterministicUuid(`lp:${lp.slug}`);
    landingPageIdsBySlug.set(lp.slug, id);
    await db.insert(landingPages).values({
      id,
      orgId,
      campaignId: campaignsByKey.get(lp.campaignKey)?.id ?? null,
      projectId: projectsResult.projectsByKey.get(lp.projectKey)?.id ?? null,
      slug: lp.slug,
      title: lp.title,
      template: lp.template,
      language: lp.language,
      contentJson: {
        heroHeadline: lp.title,
        highlights: ["Clear Marketable Title", "Ready Infrastructure", "Guided Weekend Visits"],
      },
      viewsCount: lp.viewsCount,
      submissionsCount: lp.submissionsCount,
      isPublished: true,
    });
  }

  return { campaignsByKey, landingPageIdsBySlug };
}
