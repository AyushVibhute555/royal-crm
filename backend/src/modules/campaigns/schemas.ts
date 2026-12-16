import { z } from "zod";

export const campaignChannelSchema = z.enum([
  "meta",
  "linkedin",
  "google",
  "offline",
  "event",
  "landing_page",
  "whatsapp",
  "referral",
  "import",
]);

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date string");

export const campaignIdParamsSchema = z.object({
  campaignId: z.string().uuid(),
});

export const createCampaignBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  utmKey: z.string().trim().min(2).max(64),
  channel: campaignChannelSchema,
  objective: z.string().trim().min(2).max(120),
  budgetInr: z.number().int().min(0).max(10_000_000_000),
  targetLocalities: z.array(z.string().trim().min(1).max(80)).max(25).default([]),
  projectId: z.string().uuid().nullable().optional(),
  externalId: z.string().trim().max(120).nullable().optional(),
  status: z.enum(["active", "paused", "completed"]).default("active"),
  startsAt: z.string().datetime({ offset: true }).nullable().optional(),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const updateCampaignBodySchema = createCampaignBodySchema.partial();

export const createCreativeBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  format: z.enum(["image", "video", "carousel", "text"]).default("image"),
  headline: z.string().trim().min(2).max(160),
  language: z.enum(["en", "kn", "hi"]).default("en"),
  externalId: z.string().trim().max(120).nullable().optional(),
});

export const performanceQuerySchema = z.object({
  dateFrom: dateOnlySchema.optional(),
  dateTo: dateOnlySchema.optional(),
  projectId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
});

export const adSpendConfirmRowSchema = z.object({
  spendDate: dateOnlySchema,
  campaignId: z.string().uuid(),
  creativeId: z.string().uuid().nullable(),
  impressions: z.number().int().min(0),
  clicks: z.number().int().min(0),
  spendPaise: z.number().int().min(0),
});

export const adSpendConfirmBodySchema = z.object({
  rows: z.array(adSpendConfirmRowSchema).min(1).max(5000),
  filename: z.string().trim().max(160).optional(),
});

export const creativeItemSchema = z.object({
  id: z.string().uuid(),
  campaignId: z.string().uuid(),
  name: z.string(),
  format: z.string(),
  headline: z.string(),
  language: z.enum(["en", "kn", "hi"]),
  externalId: z.string().nullable(),
  createdAt: z.string(),
});

export const campaignItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  utmKey: z.string(),
  channel: campaignChannelSchema,
  objective: z.string(),
  budgetInr: z.number(),
  targetLocalities: z.array(z.string()),
  projectId: z.string().uuid().nullable(),
  projectName: z.string().nullable(),
  externalId: z.string().nullable(),
  status: z.string(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  creativesCount: z.number().int(),
  createdAt: z.string(),
});

export const performanceMetricSchema = z.object({
  spendPaise: z.number(),
  impressions: z.number().int(),
  clicks: z.number().int(),
  leads: z.number().int(),
  qualifiedLeads: z.number().int(),
  visits: z.number().int(),
  bookings: z.number().int(),
  cplPaise: z.number().nullable(),
  cpqPaise: z.number().nullable(),
  cpvPaise: z.number().nullable(),
  cpbPaise: z.number().nullable(),
});

export const campaignsListResponseSchema = z.object({
  items: z.array(campaignItemSchema),
  isDemoMode: z.boolean(),
});

export const campaignDetailResponseSchema = z.object({
  campaign: campaignItemSchema,
  creatives: z.array(creativeItemSchema),
  recentSpend: z.array(
    z.object({
      id: z.string().uuid(),
      spendDate: z.string(),
      spendPaise: z.number(),
      impressions: z.number().int(),
      clicks: z.number().int(),
      source: z.string(),
      noteLabel: z.string().nullable(),
      creativeName: z.string().nullable(),
    }),
  ),
  isDemoMode: z.boolean(),
});

export const performanceResponseSchema = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
  totals: performanceMetricSchema,
  byCampaign: z.array(
    performanceMetricSchema.extend({
      campaignId: z.string().uuid(),
      campaignName: z.string(),
      utmKey: z.string(),
      channel: z.string(),
    }),
  ),
  byCreative: z.array(
    performanceMetricSchema.extend({
      creativeId: z.string().uuid(),
      creativeName: z.string(),
      campaignId: z.string().uuid(),
      campaignName: z.string(),
    }),
  ),
  byLocality: z.array(
    z.object({
      locality: z.string(),
      leads: z.number().int(),
      qualifiedLeads: z.number().int(),
      visits: z.number().int(),
      bookings: z.number().int(),
    }),
  ),
  isSampleData: z.boolean(),
});

export const adSpendPreviewResponseSchema = z.object({
  totalRows: z.number().int(),
  validRowsCount: z.number().int(),
  errorRowsCount: z.number().int(),
  validRows: z.array(
    adSpendConfirmRowSchema.extend({
      rowNumber: z.number().int(),
      utmKey: z.string(),
      creativeName: z.string().nullable(),
    }),
  ),
  errors: z.array(
    z.object({
      rowNumber: z.number().int(),
      message: z.string(),
    }),
  ),
  errorCsv: z.string().nullable(),
});
