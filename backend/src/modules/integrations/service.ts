import { randomInt } from "node:crypto";
import { and, count, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { z } from "zod";
import { getEnv, getWhatsAppAllowlist } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  capiEvents,
  creatives,
  integrationEvents,
  integrationStatus,
  settings,
  simulatedMetaLeads,
} from "../../db/schema/index.js";
import { capiAdapter, getOrgCapiStageMapping } from "../../integrations/capi/index.js";
import { linkedinLeadsAdapter } from "../../integrations/linkedin/index.js";
import {
  LINKEDIN_SIMULATED_SIGNATURE_HEADER,
  signLinkedinSimulatedPayload,
} from "../../integrations/linkedin/signature.js";
import { metaLeadsAdapter } from "../../integrations/meta-leads/index.js";
import { signMetaHubPayload } from "../../integrations/meta-leads/signature.js";
import { whatsappAdapter } from "../../integrations/whatsapp/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import { replayIntegrationEventById } from "../webhooks/service.js";
import { maskWebhookPayload } from "./masking.js";
import { getOrgIntegrationRetentionDays } from "./retention.js";
import { simulateWhatsappWebhookService } from "./whatsapp-simulator.js";
import type {
  listIntegrationEventsQuerySchema,
  simulateBatchBodySchema,
  simulateLinkedinLeadBodySchema,
  simulateMetaLeadBodySchema,
  testConnectionBodySchema,
  updateCapiMappingBodySchema,
} from "./schemas.js";

const SIMULATED_NAMES = [
  "Ananya Deshpande",
  "Harshavardhan Reddy",
  "Divya Krishnamurthy",
  "Sandeep Hegde",
  "Meenakshi Kulkarni",
  "Vikram Nanjunda",
  "Shruti Rajagopal",
  "KiranBabu Patil",
  "Nandita Shenoy",
  "Raghavendra Pai",
];

const SIMULATED_LOCALITIES = [
  { city: "Bengaluru", locality: "Devanahalli", lang: "en" as const },
  { city: "Bengaluru", locality: "Yelahanka", lang: "kn" as const },
  { city: "Bengaluru", locality: "Whitefield", lang: "en" as const },
  { city: "Mysuru", locality: "Hunsur Road", lang: "kn" as const },
  { city: "Bengaluru", locality: "Sarjapur Road", lang: "en" as const },
  { city: "Dubai", locality: "Dubai (NRI)", lang: "en" as const },
];

const SIMULATED_BUDGETS = ["₹45L - ₹65L", "₹60L - ₹90L", "₹85L - ₹1.2Cr", "₹35L - ₹50L"];

function assertHubReadAccess(user: AuthUserContext): string {
  if (
    user.role !== "owner_admin" &&
    user.role !== "manager" &&
    user.role !== "marketing"
  ) {
    throw new AuthorizationError(
      "Integrations hub is restricted for the Agent role",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

function assertManagerOrOwner(user: AuthUserContext): string {
  const orgId = assertHubReadAccess(user);
  if (user.role === "marketing") {
    throw new AuthorizationError(
      "Marketing role may only view integration statuses, counts, and CAPI hashes",
      403,
    );
  }
  return orgId;
}

function assertDemoSimulatorOwner(user: AuthUserContext): string {
  const env = getEnv();
  if (!env.DEMO_MODE) {
    throw new AuthorizationError("Simulators are unavailable when DEMO_MODE=false", 404);
  }
  if (user.role !== "owner_admin") {
    throw new AuthorizationError("Only Owner/Admin can run integration simulators", 403);
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

function maskTokenHint(token: string | undefined): string | null {
  if (!token) return null;
  if (token.length <= 8) return "********";
  return `${token.slice(0, 4)}****${token.slice(-4)}`;
}

function makeFakeDemoPhone(): string {
  const tail = String(randomInt(100000, 999999));
  return `+919000${tail}`;
}

function make16DigitLeadgenId(): string {
  const hi = String(randomInt(70000000, 99999999));
  const lo = String(randomInt(10000000, 99999999));
  return `${hi}${lo}`;
}

export async function getIntegrationsStatusService(user: AuthUserContext) {
  const orgId = assertHubReadAccess(user);
  const env = getEnv();
  const db = getDb();
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [statusRows, eventCounts7d, retentionDays, campRows, creativeRows] =
    await Promise.all([
      db
        .select()
        .from(integrationStatus)
        .where(eq(integrationStatus.orgId, orgId)),
      db
        .select({
          provider: integrationEvents.provider,
          status: integrationEvents.status,
          cnt: count(),
        })
        .from(integrationEvents)
        .where(
          and(
            eq(integrationEvents.orgId, orgId),
            gte(integrationEvents.receivedAt, sevenDaysAgo),
          ),
        )
        .groupBy(integrationEvents.provider, integrationEvents.status),
      getOrgIntegrationRetentionDays(orgId),
      db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          channel: campaigns.channel,
          externalCampaignId: campaigns.externalCampaignId,
        })
        .from(campaigns)
        .where(eq(campaigns.orgId, orgId))
        .orderBy(desc(campaigns.createdAt)),
      db
        .select({
          id: creatives.id,
          campaignId: creatives.campaignId,
          name: creatives.name,
          externalAdId: creatives.externalAdId,
        })
        .from(creatives)
        .where(eq(creatives.orgId, orgId)),
    ]);

  const statusMap = new Map(statusRows.map((r) => [r.provider, r]));
  const countMap = new Map<string, { processed: number; duplicate: number; failed: number }>();
  for (const r of eventCounts7d) {
    const bucket = countMap.get(r.provider) ?? {
      processed: 0,
      duplicate: 0,
      failed: 0,
    };
    if (r.status === "processed") bucket.processed += Number(r.cnt);
    if (r.status === "duplicate") bucket.duplicate += Number(r.cnt);
    if (r.status === "failed") bucket.failed += Number(r.cnt);
    countMap.set(r.provider, bucket);
  }

  const baseUrl = env.BACKEND_PUBLIC_URL.replace(/\/+$/, "");
  let isLocalhostWebhookUrl = true;
  try {
    const parsed = new URL(baseUrl);
    isLocalhostWebhookUrl =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "0.0.0.0";
  } catch {
    isLocalhostWebhookUrl = true;
  }

  const buildCounts = (key: string) => {
    const c = countMap.get(key) ?? { processed: 0, duplicate: 0, failed: 0 };
    return {
      ...c,
      total: c.processed + c.duplicate + c.failed,
    };
  };

  const creativesByCamp = new Map<
    string,
    { id: string; name: string; externalId: string | null }[]
  >();
  for (const cr of creativeRows) {
    const list = creativesByCamp.get(cr.campaignId) ?? [];
    list.push({ id: cr.id, name: cr.name, externalId: cr.externalAdId });
    creativesByCamp.set(cr.campaignId, list);
  }

  const metaStatus = statusMap.get("meta_lead_ads");
  const liStatus = statusMap.get("linkedin_lead_gen");
  const waStatus = statusMap.get("whatsapp_cloud");
  const igStatus = statusMap.get("instagram_messenger");
  const capiStatus = statusMap.get("meta_capi");

  const cards = [
    {
      key: "whatsapp_cloud",
      displayName: "WhatsApp Cloud API",
      mode: whatsappAdapter.mode(),
      description:
        "Two-way Cloud API inbox templates, 24-hour customer service window, BSUID phoneless threads, and delivery receipts.",
      note:
        whatsappAdapter.mode() === "live"
          ? `Live Cloud API active (${env.META_GRAPH_VERSION}; ${getWhatsAppAllowlist().length} allowlisted token(s); is_demo_seed contacts always blocked).`
          : "WHATSAPP_MODE=simulated locally. Signed webhooks at /api/webhooks/whatsapp ingest messages & statuses; outbound stays simulated.",
      webhookUrl: `${baseUrl}/api/webhooks/whatsapp`,
      signatureHeader: "X-Hub-Signature-256",
      verifyTokenMasked: maskTokenHint(env.WHATSAPP_VERIFY_TOKEN),
      canRevealVerifyToken: user.role === "owner_admin",
      canTestConnection: env.DEMO_MODE && user.role === "owner_admin",
      arrivesInMilestone: null,
      checklist: [
        "Set WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN & META_APP_SECRET",
        "Register GET/POST webhook directly on backend /api/webhooks/whatsapp",
        "Add approved test numbers or BSUIDs to WHATSAPP_ALLOWLIST",
      ],
      lastEventAt: waStatus?.lastEventAt?.toISOString() ?? null,
      lastError: waStatus?.lastError ?? null,
      counts7d: buildCounts("whatsapp_cloud"),
    },
    {
      key: "meta_leads",
      displayName: "Meta Lead Ads",
      mode: metaLeadsAdapter.mode(),
      description:
        "Instant Facebook/Instagram Lead Form webhook ingestion with 15–17 digit leadgen_id & external campaign attribution.",
      note: "Simulated adapter active (reads simulated_meta_leads; live Graph API retrieval disabled in M4b).",
      webhookUrl: `${baseUrl}/api/webhooks/meta-leads`,
      signatureHeader: "X-Hub-Signature-256",
      verifyTokenMasked: maskTokenHint(env.META_LEADS_VERIFY_TOKEN),
      canRevealVerifyToken: user.role === "owner_admin",
      canTestConnection: env.DEMO_MODE && user.role === "owner_admin",
      arrivesInMilestone: null,
      checklist: [
        "Configure META_APP_SECRET & META_LEADS_VERIFY_TOKEN (no defaults)",
        "Verify raw-body X-Hub-Signature-256 handshake directly against backend",
        "Match campaigns.external_campaign_id & creatives.external_ad_id",
      ],
      lastEventAt: metaStatus?.lastEventAt?.toISOString() ?? null,
      lastError: metaStatus?.lastError ?? null,
      counts7d: buildCounts("meta_leads"),
    },
    {
      key: "instagram_messenger",
      displayName: "Instagram & Messenger",
      mode: "simulated" as const,
      description:
        "Direct DM / story-reply lead capture and unified inbox thread syncing.",
      note: "Arrives in Milestone M5.",
      webhookUrl: null,
      signatureHeader: null,
      verifyTokenMasked: null,
      canRevealVerifyToken: false,
      canTestConnection: false,
      arrivesInMilestone: "M5",
      checklist: [
        "Connect Instagram Business account via Meta App review (M5)",
      ],
      lastEventAt: igStatus?.lastEventAt?.toISOString() ?? null,
      lastError: igStatus?.lastError ?? null,
      counts7d: buildCounts("instagram_messenger"),
    },
    {
      key: "linkedin_leads",
      displayName: "LinkedIn Lead Gen Forms",
      mode: linkedinLeadsAdapter.mode(),
      description:
        "B2B & NRI investor Lead Gen Form webhook capture with campaign and creative attribution.",
      note: "Simulated mode using X-Royal-Simulated-Signature. Real access requires a separate approved LinkedIn Marketing app and a verified LinkedIn company page.",
      webhookUrl: `${baseUrl}/api/webhooks/linkedin-leads`,
      signatureHeader: LINKEDIN_SIMULATED_SIGNATURE_HEADER,
      verifyTokenMasked: null,
      canRevealVerifyToken: false,
      canTestConnection: env.DEMO_MODE && user.role === "owner_admin",
      arrivesInMilestone: null,
      checklist: [
        "Requires separate approved LinkedIn Marketing Developer application",
        "Requires verified company page linked to Campaign Manager",
        "Uses isolated signature verification function ready for production secret swap",
      ],
      lastEventAt: liStatus?.lastEventAt?.toISOString() ?? null,
      lastError: liStatus?.lastError ?? null,
      counts7d: buildCounts("linkedin_leads"),
    },
    {
      key: "website_landing_pages",
      displayName: "Website & Landing Pages",
      mode: "live" as const,
      description:
        "Server-rendered bilingual EN/KN microsites (/lp/[slug]) with HMAC tokens, IP & DB phone rate limits, and consent hashes.",
      note: null,
      webhookUrl: null,
      signatureHeader: null,
      verifyTokenMasked: null,
      canRevealVerifyToken: false,
      canTestConnection: false,
      arrivesInMilestone: null,
      checklist: [
        "PUBLIC_FORM_SECRET and TRUSTED_PROXY_HOPS validated",
        "RERA publish guard & structured 64 KB JSON schema enforced",
      ],
      lastEventAt: now.toISOString(),
      lastError: null,
      counts7d: { processed: 0, duplicate: 0, failed: 0, total: 0 },
    },
    {
      key: "meta_capi",
      displayName: "Meta Conversions API (CAPI)",
      mode: capiAdapter.mode(),
      description:
        "Simulated conversion stage log for leads with meta_lead_id, normalizing & SHA-256 hashing customer parameters.",
      note: "Simulated only (no live Meta network calls in M4b; META_CAPI_MODE=live refused at startup).",
      webhookUrl: null,
      signatureHeader: null,
      verifyTokenMasked: null,
      canRevealVerifyToken: false,
      canTestConnection: false,
      arrivesInMilestone: null,
      checklist: [
        "Configure stage-to-event mapping in Conversions API tab",
        "Verify only hashed user_data (never raw phone or email) is stored",
      ],
      lastEventAt: capiStatus?.lastEventAt?.toISOString() ?? null,
      lastError: capiStatus?.lastError ?? null,
      counts7d: { processed: 0, duplicate: 0, failed: 0, total: 0 },
    },
    {
      key: "ad_spend_sync",
      displayName: "Ad Spend Import & Mock Sync",
      mode: env.DEMO_MODE ? ("simulated" as const) : ("live" as const),
      description:
        "2 MB in-memory CSV spend import stored as exact integer paise, plus DEMO_MODE simulated daily sync.",
      note: env.DEMO_MODE
        ? "CSV import is Live; 'Sync mock spend' is Simulated (DEMO_MODE)."
        : "CSV daily spend import active.",
      webhookUrl: null,
      signatureHeader: null,
      verifyTokenMasked: null,
      canRevealVerifyToken: false,
      canTestConnection: false,
      arrivesInMilestone: null,
      checklist: ["Upload CSV spend on /campaigns or run simulated sync in demo"],
      lastEventAt: null,
      lastError: null,
      counts7d: { processed: 0, duplicate: 0, failed: 0, total: 0 },
    },
  ];

  return {
    role: user.role,
    isDemoMode: env.DEMO_MODE,
    backendPublicUrl: baseUrl,
    isLocalhostWebhookUrl,
    retentionDays,
    cards,
    simulatorCampaigns: campRows.map((c) => ({
      id: c.id,
      name: c.name,
      channel: c.channel,
      externalId: c.externalCampaignId,
      creatives: creativesByCamp.get(c.id) ?? [],
    })),
  };
}

export async function revealMetaVerifyTokenService(
  user: AuthUserContext,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      "Only Owner/Admin can reveal the webhook verify token",
      403,
    );
  }
  const env = getEnv();
  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "webhook_token_revealed",
    targetType: "integration",
    targetId: "meta_leads",
    ipAddress,
  });
  return { token: env.META_LEADS_VERIFY_TOKEN ?? "" };
}

export async function listIntegrationEventsService(
  user: AuthUserContext,
  query: z.infer<typeof listIntegrationEventsQuerySchema>,
) {
  const orgId = assertHubReadAccess(user);
  const db = getDb();
  const retentionDays = await getOrgIntegrationRetentionDays(orgId);

  const countRows = await db
    .select({
      status: integrationEvents.status,
      cnt: count(),
    })
    .from(integrationEvents)
    .where(eq(integrationEvents.orgId, orgId))
    .groupBy(integrationEvents.status);

  const statusCounts = { received: 0, processed: 0, duplicate: 0, failed: 0 };
  for (const r of countRows) {
    statusCounts[r.status] = Number(r.cnt);
  }

  // Marketing sees counts by status ONLY, never webhook payloads
  if (user.role === "marketing") {
    return {
      role: user.role,
      payloadsRedactedForRole: true,
      retentionDays,
      page: query.page,
      pageSize: query.pageSize,
      total: 0,
      statusCounts,
      items: [],
    };
  }

  const conditions: SQL[] = [eq(integrationEvents.orgId, orgId)];
  if (query.provider) {
    conditions.push(eq(integrationEvents.provider, query.provider));
  }
  if (query.status) {
    conditions.push(eq(integrationEvents.status, query.status));
  }
  if (query.dateFrom) {
    const d = new Date(query.dateFrom);
    if (!Number.isNaN(d.getTime())) {
      conditions.push(gte(integrationEvents.receivedAt, d));
    }
  }
  if (query.dateTo) {
    const d = new Date(query.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      conditions.push(lte(integrationEvents.receivedAt, d));
    }
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.pageSize;

  const [[totalRow], rows] = await Promise.all([
    db.select({ value: count() }).from(integrationEvents).where(whereClause),
    db
      .select()
      .from(integrationEvents)
      .where(whereClause)
      .orderBy(desc(integrationEvents.receivedAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    role: user.role,
    payloadsRedactedForRole: false,
    retentionDays,
    page: query.page,
    pageSize: query.pageSize,
    total: Number(totalRow?.value ?? 0),
    statusCounts,
    items: rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      eventKey: row.eventKey,
      status: row.status,
      error: row.error,
      replayCount: row.replayCount,
      receivedAt: row.receivedAt.toISOString(),
      processedAt: row.processedAt?.toISOString() ?? null,
      payload: maskWebhookPayload(row.payload),
    })),
  };
}

export async function replayIntegrationEventService(
  user: AuthUserContext,
  eventId: string,
  ipAddress: string | null,
) {
  const orgId = assertManagerOrOwner(user);
  const result = await replayIntegrationEventById(orgId, eventId);
  if (!result) {
    throw new AuthorizationError("Integration event not found", 404);
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "integration_event_replayed",
    targetType: "integration_event",
    targetId: eventId,
    ipAddress,
    metadata: {
      provider: result.event.provider,
      status: result.event.status,
      reprocessed: result.reprocessed,
    },
  });

  return {
    ok: result.event.status === "processed",
    reprocessed: result.reprocessed,
    note: result.note,
    event: {
      id: result.event.id,
      provider: result.event.provider,
      eventKey: result.event.eventKey,
      status: result.event.status,
      error: result.event.error,
      replayCount: result.event.replayCount,
      receivedAt: result.event.receivedAt.toISOString(),
      processedAt: result.event.processedAt?.toISOString() ?? null,
      payload: maskWebhookPayload(result.event.payload),
    },
  };
}

export async function getCapiOverviewService(user: AuthUserContext) {
  const orgId = assertHubReadAccess(user);
  const db = getDb();
  const mode = capiAdapter.mode();

  const [stageMapping, rows] = await Promise.all([
    getOrgCapiStageMapping(db, orgId),
    db
      .select()
      .from(capiEvents)
      .where(eq(capiEvents.orgId, orgId))
      .orderBy(desc(capiEvents.createdAt))
      .limit(100),
  ]);

  return {
    mode,
    stageMapping,
    items: rows.map((r) => ({
      id: r.id,
      leadId: r.leadId,
      eventId: r.eventId,
      eventName: r.eventName,
      stage: r.stage,
      status: r.status,
      mode: r.mode,
      payload: (r.payload ?? {}) as Record<string, unknown>,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function updateCapiMappingService(
  user: AuthUserContext,
  body: z.infer<typeof updateCapiMappingBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertManagerOrOwner(user);
  const db = getDb();

  await db
    .insert(settings)
    .values({
      orgId,
      key: "capi_stage_mapping",
      value: body.mapping,
      updatedById: user.id,
    })
    .onConflictDoUpdate({
      target: [settings.orgId, settings.key],
      set: { value: body.mapping, updatedById: user.id, updatedAt: new Date() },
    });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "capi_mapping_updated",
    targetType: "settings",
    targetId: orgId,
    ipAddress,
    metadata: { mapping: body.mapping },
  });

  return getCapiOverviewService(user);
}

export async function updateRetentionService(
  user: AuthUserContext,
  days: number,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError("Only Owner/Admin can change retention settings", 403);
  }
  const db = getDb();
  await db
    .insert(settings)
    .values({
      orgId: user.orgId,
      key: "integration_event_retention_days",
      value: { days },
      updatedById: user.id,
    })
    .onConflictDoUpdate({
      target: [settings.orgId, settings.key],
      set: { value: { days }, updatedById: user.id, updatedAt: new Date() },
    });

  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "setting_change",
    targetType: "settings",
    targetId: "integration_event_retention_days",
    ipAddress,
    metadata: { days },
  });

  return { retentionDays: days };
}

async function dispatchSignedMetaWebhook(params: {
  server: FastifyInstance;
  orgId: string;
  campaignExtId: string | null;
  adExtId: string | null;
  formName: string;
  seedIndex: number;
}) {
  const env = getEnv();
  const db = getDb();
  const leadgenId = make16DigitLeadgenId();
  const formId = `FORM-META-${params.formName.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "DEMO"}`;
  const name = SIMULATED_NAMES[params.seedIndex % SIMULATED_NAMES.length]!;
  const loc = SIMULATED_LOCALITIES[params.seedIndex % SIMULATED_LOCALITIES.length]!;
  const budgetText = SIMULATED_BUDGETS[params.seedIndex % SIMULATED_BUDGETS.length]!;
  const fakePhone = makeFakeDemoPhone();
  const slugName = name.toLowerCase().replace(/[^a-z]+/g, ".");
  const email = `${slugName}.${leadgenId.slice(-4)}@demo.royalinfra.invalid`;

  await db.insert(simulatedMetaLeads).values({
    orgId: params.orgId,
    leadgenId,
    formId,
    formName: params.formName,
    pageId: "PAGE-ROYAL-CRM-DEMO",
    campaignExtId: params.campaignExtId,
    adsetExtId: params.campaignExtId ? `ADSET-${params.campaignExtId}` : null,
    adExtId: params.adExtId,
    fullName: name,
    phone: fakePhone,
    email,
    city: loc.city,
    locality: loc.locality,
    budgetText,
    preferredLanguage: loc.lang,
    fieldData: {
      full_name: name,
      phone_number: fakePhone,
      email,
      city: loc.city,
      preferred_locality: loc.locality,
      budget: budgetText,
    },
  });

  const webhookPayload = {
    object: "page",
    entry: [
      {
        id: "PAGE-ROYAL-CRM-DEMO",
        time: Math.floor(Date.now() / 1000),
        changes: [
          {
            field: "leadgen",
            value: {
              leadgen_id: leadgenId,
              form_id: formId,
              page_id: "PAGE-ROYAL-CRM-DEMO",
              campaign_id: params.campaignExtId,
              adgroup_id: params.campaignExtId ? `ADSET-${params.campaignExtId}` : null,
              ad_id: params.adExtId,
              created_time: Math.floor(Date.now() / 1000),
            },
          },
        ],
      },
    ],
  };

  const rawBuf = Buffer.from(JSON.stringify(webhookPayload), "utf8");
  const sig = signMetaHubPayload(rawBuf, env.META_APP_SECRET!);

  const res = await params.server.inject({
    method: "POST",
    url: "/api/webhooks/meta-leads",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": sig,
    },
    payload: rawBuf,
  });

  const body = res.json() as { status?: string };
  return {
    provider: "meta_leads",
    eventKey: leadgenId,
    status: body.status ?? String(res.statusCode),
  };
}

async function dispatchSignedLinkedinWebhook(params: {
  server: FastifyInstance;
  campaignExtId: string | null;
  creativeExtId: string | null;
  formName: string;
  seedIndex: number;
}) {
  const env = getEnv();
  const leadgenResponseId = `li-sim-${Date.now()}-${randomInt(1000, 9999)}`;
  const name = SIMULATED_NAMES[(params.seedIndex + 3) % SIMULATED_NAMES.length]!;
  const loc = SIMULATED_LOCALITIES[(params.seedIndex + 2) % SIMULATED_LOCALITIES.length]!;
  const fakePhone = makeFakeDemoPhone();
  const slugName = name.toLowerCase().replace(/[^a-z]+/g, ".");

  const payload = {
    leadgenResponseId,
    formId: `LI-${params.formName.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "NRI"}`,
    campaignId: params.campaignExtId,
    creativeId: params.creativeExtId,
    fullName: name,
    phone: fakePhone,
    email: `${slugName}.${leadgenResponseId.slice(-4)}@demo.royalinfra.invalid`,
    city: loc.city,
    locality: loc.locality,
    preferredLanguage: loc.lang,
    budgetInr: 9500000,
  };

  const rawBuf = Buffer.from(JSON.stringify(payload), "utf8");
  const sig = signLinkedinSimulatedPayload(
    rawBuf,
    env.LINKEDIN_SIMULATED_SECRET!,
  );

  const res = await params.server.inject({
    method: "POST",
    url: "/api/webhooks/linkedin-leads",
    headers: {
      "content-type": "application/json",
      [LINKEDIN_SIMULATED_SIGNATURE_HEADER]: sig,
    },
    payload: rawBuf,
  });

  const body = res.json() as { status?: string };
  return {
    provider: "linkedin_leads",
    eventKey: leadgenResponseId,
    status: body.status ?? String(res.statusCode),
  };
}

async function resolveCampaignAndCreativeExtIds(
  orgId: string,
  channelFallback: "meta" | "linkedin",
  campaignId?: string,
  creativeId?: string,
) {
  const db = getDb();
  let camp = null;
  if (campaignId) {
    const [found] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.orgId, orgId), eq(campaigns.id, campaignId)))
      .limit(1);
    camp = found ?? null;
  } else {
    const [found] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.orgId, orgId), eq(campaigns.channel, channelFallback)))
      .limit(1);
    camp = found ?? null;
  }

  let cr = null;
  if (creativeId) {
    const [found] = await db
      .select()
      .from(creatives)
      .where(and(eq(creatives.orgId, orgId), eq(creatives.id, creativeId)))
      .limit(1);
    cr = found ?? null;
  } else if (camp) {
    const [found] = await db
      .select()
      .from(creatives)
      .where(and(eq(creatives.orgId, orgId), eq(creatives.campaignId, camp.id)))
      .limit(1);
    cr = found ?? null;
  }

  return {
    campaignExtId: camp?.externalCampaignId ?? null,
    creativeExtId: cr?.externalAdId ?? null,
  };
}

export async function simulateMetaLeadService(
  server: FastifyInstance,
  user: AuthUserContext,
  body: z.infer<typeof simulateMetaLeadBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertDemoSimulatorOwner(user);
  const { campaignExtId, creativeExtId } =
    await resolveCampaignAndCreativeExtIds(
      orgId,
      "meta",
      body.campaignId,
      body.creativeId,
    );

  const ev = await dispatchSignedMetaWebhook({
    server,
    orgId,
    campaignExtId,
    adExtId: creativeExtId,
    formName: body.formName ?? "Royal Greens Plot Brochure Form",
    seedIndex: randomInt(0, SIMULATED_NAMES.length),
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "integration_simulated",
    targetType: "meta_leads",
    targetId: ev.eventKey,
    ipAddress,
    metadata: { count: 1, provider: "meta_leads", status: ev.status },
  });

  return {
    ok: true,
    label: "Simulated" as const,
    createdCount: 1,
    events: [ev],
  };
}

export async function simulateLinkedinLeadService(
  server: FastifyInstance,
  user: AuthUserContext,
  body: z.infer<typeof simulateLinkedinLeadBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertDemoSimulatorOwner(user);
  const { campaignExtId, creativeExtId } =
    await resolveCampaignAndCreativeExtIds(orgId, "linkedin", body.campaignId);

  const ev = await dispatchSignedLinkedinWebhook({
    server,
    campaignExtId,
    creativeExtId,
    formName: body.formName ?? "NRI Farmland & Plots Portfolio",
    seedIndex: randomInt(0, SIMULATED_NAMES.length),
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "integration_simulated",
    targetType: "linkedin_leads",
    targetId: ev.eventKey,
    ipAddress,
    metadata: { count: 1, provider: "linkedin_leads", status: ev.status },
  });

  return {
    ok: true,
    label: "Simulated" as const,
    createdCount: 1,
    events: [ev],
  };
}

export async function simulateBatchService(
  server: FastifyInstance,
  user: AuthUserContext,
  body: z.infer<typeof simulateBatchBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertDemoSimulatorOwner(user);
  const [metaExt, liExt] = await Promise.all([
    resolveCampaignAndCreativeExtIds(orgId, "meta"),
    resolveCampaignAndCreativeExtIds(orgId, "linkedin"),
  ]);

  const events = [];
  for (let i = 0; i < body.count; i += 1) {
    if (i % 3 === 0) {
      events.push(
        await dispatchSignedLinkedinWebhook({
          server,
          campaignExtId: liExt.campaignExtId,
          creativeExtId: liExt.creativeExtId,
          formName: "NRI Portfolio Lead Form",
          seedIndex: i,
        }),
      );
    } else {
      events.push(
        await dispatchSignedMetaWebhook({
          server,
          orgId,
          campaignExtId: metaExt.campaignExtId,
          adExtId: metaExt.creativeExtId,
          formName: "Airport Corridor Instant Form",
          seedIndex: i,
        }),
      );
    }
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "integration_simulated",
    targetType: "batch",
    ipAddress,
    metadata: { count: events.length },
  });

  return {
    ok: true,
    label: "Simulated" as const,
    createdCount: events.length,
    events,
  };
}

export async function testConnectionService(
  server: FastifyInstance,
  user: AuthUserContext,
  body: z.infer<typeof testConnectionBodySchema>,
  ipAddress: string | null,
) {
  if (body.provider === "meta_leads") {
    return simulateMetaLeadService(
      server,
      user,
      { formName: "Connection Test Event" },
      ipAddress,
    );
  }
  if (body.provider === "whatsapp_cloud") {
    return simulateWhatsappWebhookService(
      server,
      user,
      {
        scenario: "bsuid_inbound",
        messageText: "Connection test inbound message (BSUID)",
      },
      ipAddress,
    );
  }
  return simulateLinkedinLeadService(
    server,
    user,
    { formName: "Connection Test Event" },
    ipAddress,
  );
}
