import { z } from "zod";

export const integrationModeSchema = z.enum(["live", "simulated", "not_connected"]);

export const integrationProviderFilterSchema = z.enum([
  "meta_leads",
  "linkedin_leads",
  "whatsapp_cloud",
]);

export const integrationEventStatusSchema = z.enum([
  "received",
  "processed",
  "duplicate",
  "failed",
]);

export const integrationCardSchema = z.object({
  key: z.string(),
  displayName: z.string(),
  mode: integrationModeSchema,
  description: z.string(),
  note: z.string().nullable(),
  webhookUrl: z.string().nullable(),
  signatureHeader: z.string().nullable(),
  verifyTokenMasked: z.string().nullable(),
  canRevealVerifyToken: z.boolean(),
  canTestConnection: z.boolean(),
  arrivesInMilestone: z.string().nullable(),
  checklist: z.array(z.string()),
  lastEventAt: z.string().nullable(),
  lastError: z.string().nullable(),
  counts7d: z.object({
    processed: z.number().int(),
    duplicate: z.number().int(),
    failed: z.number().int(),
    total: z.number().int(),
  }),
});

export const integrationsStatusResponseSchema = z.object({
  role: z.string(),
  isDemoMode: z.boolean(),
  backendPublicUrl: z.string(),
  isLocalhostWebhookUrl: z.boolean(),
  retentionDays: z.number().int(),
  cards: z.array(integrationCardSchema),
  simulatorCampaigns: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      channel: z.string(),
      externalId: z.string().nullable(),
      creatives: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          externalId: z.string().nullable(),
        }),
      ),
    }),
  ),
});

export const revealVerifyTokenResponseSchema = z.object({
  token: z.string(),
});

export const listIntegrationEventsQuerySchema = z.object({
  provider: integrationProviderFilterSchema.optional(),
  status: integrationEventStatusSchema.optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const integrationEventItemSchema = z.object({
  id: z.string().uuid(),
  provider: z.string(),
  eventKey: z.string(),
  status: integrationEventStatusSchema,
  error: z.string().nullable(),
  replayCount: z.number().int(),
  receivedAt: z.string(),
  processedAt: z.string().nullable(),
  payload: z.record(z.string(), z.unknown()),
});

export const listIntegrationEventsResponseSchema = z.object({
  role: z.string(),
  payloadsRedactedForRole: z.boolean(),
  retentionDays: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  statusCounts: z.object({
    received: z.number().int(),
    processed: z.number().int(),
    duplicate: z.number().int(),
    failed: z.number().int(),
  }),
  items: z.array(integrationEventItemSchema),
});

export const eventIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const replayEventResponseSchema = z.object({
  ok: z.boolean(),
  reprocessed: z.boolean(),
  note: z.string(),
  event: integrationEventItemSchema,
});

export const capiOverviewResponseSchema = z.object({
  mode: integrationModeSchema,
  stageMapping: z.record(z.string(), z.string()),
  items: z.array(
    z.object({
      id: z.string().uuid(),
      leadId: z.string().uuid().nullable(),
      eventId: z.string().nullable(),
      eventName: z.string(),
      stage: z.string(),
      status: z.string(),
      mode: z.string(),
      payload: z.record(z.string(), z.unknown()),
      createdAt: z.string(),
    }),
  ),
});

const capiEventNameSchema = z.string().trim().min(1).max(80);

export const updateCapiMappingBodySchema = z.object({
  mapping: z
    .object({
      new: capiEventNameSchema,
      contacted: capiEventNameSchema,
      qualified: capiEventNameSchema,
      visit_scheduled: capiEventNameSchema,
      visited: capiEventNameSchema,
      negotiation: capiEventNameSchema,
      booked: capiEventNameSchema,
      lost: capiEventNameSchema,
    })
    .partial()
    .strict(),
});

export const updateRetentionBodySchema = z.object({
  days: z.coerce.number().int().min(7).max(365),
});

export const simulateMetaLeadBodySchema = z.object({
  campaignId: z.string().uuid().optional(),
  creativeId: z.string().uuid().optional(),
  formName: z.string().trim().min(2).max(120).optional(),
});

export const simulateLinkedinLeadBodySchema = z.object({
  campaignId: z.string().uuid().optional(),
  formName: z.string().trim().min(2).max(120).optional(),
});

export const simulateBatchBodySchema = z.object({
  count: z.coerce.number().int().min(1).max(25).default(5),
});

export const simulateWhatsappWebhookBodySchema = z.object({
  scenario: z
    .enum(["phone_inbound", "bsuid_inbound", "status_read"])
    .default("bsuid_inbound"),
  messageText: z.string().trim().min(1).max(500).optional(),
  targetWamid: z.string().trim().min(4).max(120).optional(),
});

export const testConnectionBodySchema = z.object({
  provider: z.enum(["meta_leads", "linkedin_leads", "whatsapp_cloud"]),
});

export const simulationActionResponseSchema = z.object({
  ok: z.boolean(),
  label: z.literal("Simulated"),
  createdCount: z.number().int(),
  events: z.array(
    z.object({
      provider: z.string(),
      eventKey: z.string(),
      status: z.string(),
    }),
  ),
});
