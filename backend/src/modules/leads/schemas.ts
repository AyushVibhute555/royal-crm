import { z } from "zod";
import { safeOptionalFreeText } from "../governance/pii.js";
import { userRoleSchema } from "../auth/schemas.js";

export const leadStageSchema = z.enum([
  "new",
  "contacted",
  "qualified",
  "visit_scheduled",
  "visited",
  "negotiation",
  "booked",
  "lost",
]);

export const leadSourceSchema = z.enum([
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

export const preferredLanguageSchema = z.enum(["en", "kn", "hi"]);

export const buyerTypeSchema = z.enum([
  "end_user",
  "investor",
  "nri",
  "weekend_home",
]);

export const listLeadsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().trim().optional(),
  stage: leadStageSchema.optional(),
  source: leadSourceSchema.optional(),
  campaignId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  ownerId: z.string().trim().optional(),
  unassigned: z.coerce.boolean().optional(),
  locality: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  sortBy: z
    .enum(["createdAt", "lastActivityAt", "score", "fullName", "stage"])
    .default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
});

export const serializedContactSchema = z.object({
  id: z.string(),
  fullName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  maskedPhone: z.string().nullable(),
  maskedEmail: z.string().nullable(),
  canReveal: z.boolean(),
  city: z.string().nullable(),
  locality: z.string().nullable(),
  preferredLanguage: z.string().nullable(),
});

export const serializedLeadSchema = z.object({
  id: z.string(),
  fullName: z.string().nullable(),
  stage: z.string(),
  status: z.string(),
  source: z.string(),
  locality: z.string().nullable(),
  preferredLanguage: z.string(),
  buyerType: z.string(),
  score: z.number(),
  scoreBand: z.string(),
  scoreReasons: z.array(z.string()),
  scoreLabel: z.string(),
  budgetMinInr: z.number().nullable(),
  budgetMaxInr: z.number().nullable(),
  tags: z.array(z.string()),
  bookingDetailsPending: z.boolean(),
  lostReason: z.string().nullable(),
  lostNote: z.string().nullable(),
  ownerId: z.string().nullable(),
  ownerName: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  campaignId: z.string().nullable(),
  campaignName: z.string().nullable(),
  lastActivityAt: z.string(),
  createdAt: z.string(),
  contact: serializedContactSchema,
});

export const listLeadsResponseSchema = z.object({
  role: userRoleSchema,
  scope: z.enum(["all", "owner_only"]),
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  totalPages: z.number(),
  items: z.array(serializedLeadSchema),
});

export const leadOptionsResponseSchema = z.object({
  projects: z.array(z.object({ id: z.string(), name: z.string(), city: z.string() })),
  campaigns: z.array(z.object({ id: z.string(), name: z.string(), channel: z.string() })),
  owners: z.array(z.object({ id: z.string(), name: z.string(), role: z.string() })),
  localities: z.array(z.string()),
  tags: z.array(z.string()),
});

export const leadIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const taskIdParamsSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
});

export const viewIdParamsSchema = z.object({
  viewId: z.string().uuid(),
});

export const createLeadBodySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  locality: z.string().trim().max(120).optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  source: leadSourceSchema.default("landing_page"),
  preferredLanguage: preferredLanguageSchema.default("en"),
  buyerType: buyerTypeSchema.default("end_user"),
  budgetMinInr: z.number().nonnegative().optional().nullable(),
  budgetMaxInr: z.number().nonnegative().optional().nullable(),
  ownerId: z.string().trim().optional().nullable(),
  tags: z.array(z.string().trim().min(1)).max(15).optional(),
  note: z.string().trim().max(1000).optional().nullable(),
});

export const createLeadResponseSchema = z.object({
  item: serializedLeadSchema,
  deduplicated: z.boolean(),
  duplicateWarning: z.string().nullable().default(null),
});

export const updateLeadBodySchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  locality: z.string().trim().max(120).optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  preferredLanguage: preferredLanguageSchema.optional(),
  buyerType: buyerTypeSchema.optional(),
  budgetMinInr: z.number().nonnegative().optional().nullable(),
  budgetMaxInr: z.number().nonnegative().optional().nullable(),
  stage: leadStageSchema.optional(),
  lostReason: z.string().trim().max(200).refine(safeOptionalFreeText, "Do not enter personal data").optional().nullable(),
  lostNote: z.string().trim().max(1000).refine(safeOptionalFreeText, "Do not enter personal data").optional().nullable(),
  ownerId: z.string().trim().optional().nullable(),
  tags: z.array(z.string().trim().min(1)).max(20).optional(),
});

export const bulkLeadsBodySchema = z.object({
  leadIds: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(["assign", "change_stage", "add_tag"]),
  ownerId: z.string().trim().optional(),
  stage: leadStageSchema.optional(),
  lostReason: z.string().trim().refine(safeOptionalFreeText, "Do not enter personal data").optional(),
  lostNote: z.string().trim().refine(safeOptionalFreeText, "Do not enter personal data").optional(),
  tag: z.string().trim().min(1).max(40).optional(),
});

export const bulkLeadsResponseSchema = z.object({
  updatedCount: z.number(),
});

export const revealContactBodySchema = z.object({
  reason: z.string().trim().max(240).refine(safeOptionalFreeText, "Do not enter personal data").optional(),
});

export const revealContactResponseSchema = z.object({
  phone: z.string().nullable(),
  email: z.string().nullable(),
  usedToday: z.number(),
  dailyLimit: z.number(),
  remainingToday: z.number(),
});

export const taskItemSchema = z.object({
  id: z.string(),
  leadId: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  taskType: z.string(),
  dueAt: z.string(),
  status: z.enum(["open", "completed", "cancelled"]),
  completedAt: z.string().nullable(),
  assignedToId: z.string().nullable(),
  assignedToName: z.string().nullable(),
  createdAt: z.string(),
});

export const createTaskBodySchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().nullable(),
  taskType: z.string().trim().max(60).default("follow_up"),
  dueAt: z.string().datetime(),
  assignedToId: z.string().trim().optional().nullable(),
});

export const updateTaskBodySchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  dueAt: z.string().datetime().optional(),
  status: z.enum(["open", "completed", "cancelled"]).optional(),
});

export const createNoteBodySchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const leadEventItemSchema = z.object({
  id: z.string(),
  eventType: z.string(),
  summary: z.string(),
  actorName: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
});

export const duplicateCandidateSchema = z.object({
  leadId: z.string(),
  fullName: z.string().nullable(),
  maskedPhone: z.string().nullable(),
  phone: z.string().nullable(),
  maskedEmail: z.string().nullable(),
  email: z.string().nullable(),
  locality: z.string().nullable(),
  projectId: z.string().nullable(),
  budgetMinInr: z.number().nullable(),
  budgetMaxInr: z.number().nullable(),
  preferredLanguage: z.string(),
  buyerType: z.string(),
  ownerId: z.string().nullable(),
  stage: z.string(),
  createdAt: z.string(),
  matchType: z.enum(["exact_phone", "exact_email", "fuzzy_name_locality"]),
  similarityScore: z.number(),
});

export const mergeLeadBodySchema = z.object({
  duplicateLeadId: z.string().uuid(),
  fieldChoices: z.object({
    fullName: z.enum(["primary", "duplicate"]).default("primary"),
    phone: z.enum(["primary", "duplicate"]).default("primary"),
    email: z.enum(["primary", "duplicate"]).default("primary"),
    locality: z.enum(["primary", "duplicate"]).default("primary"),
    projectId: z.enum(["primary", "duplicate"]).default("primary"),
    budget: z.enum(["primary", "duplicate"]).default("primary"),
    preferredLanguage: z.enum(["primary", "duplicate"]).default("primary"),
    buyerType: z.enum(["primary", "duplicate"]).default("primary"),
    ownerId: z.enum(["primary", "duplicate"]).default("primary"),
  }),
});

export const leadDetailResponseSchema = z.object({
  lead: serializedLeadSchema,
  attribution: z.object({
    source: z.string(),
    campaignName: z.string().nullable(),
    adSet: z.string().nullable(),
    creativeName: z.string().nullable(),
    landingPageSlug: z.string().nullable(),
    utmSource: z.string().nullable(),
    utmMedium: z.string().nullable(),
    utmCampaign: z.string().nullable(),
    utmContent: z.string().nullable(),
    utmTerm: z.string().nullable(),
    fbclid: z.string().nullable(),
    gclid: z.string().nullable(),
  }),
  interestedPlots: z.array(
    z.object({
      id: z.string(),
      plotNumber: z.string(),
      areaSqft: z.number(),
      status: z.string(),
    }),
  ),
  heldUnits: z.array(
    z.object({
      holdId: z.string(),
      assetType: z.enum(["plot", "parcel"]),
      assetId: z.string(),
      unitCode: z.string(),
      projectId: z.string(),
      projectName: z.string(),
      areaSqft: z.number(),
      totalPriceInr: z.number(),
      expiresAt: z.string(),
      canReleaseHold: z.boolean(),
    }),
  ),
  serverNow: z.string(),
  tasks: z.array(taskItemSchema),
  notes: z.array(leadEventItemSchema),
  timeline: z.array(leadEventItemSchema),
  duplicatesCount: z.number(),
  restrictedDuplicateWarning: z.string().nullable().default(null),
  consent: z.object({
    status: z.enum(["granted", "legacy_unverified", "revoked", "missing"]),
    channel: z.string().nullable(),
    noticeText: z.string().nullable(),
    consentedAt: z.string().nullable(),
  }),
  revealQuota: z.object({
    usedToday: z.number(),
    dailyLimit: z.number(),
    remainingToday: z.number(),
  }),
});

export const savedViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  isShared: z.boolean(),
  isOwner: z.boolean(),
  filtersJson: z.record(z.string(), z.unknown()),
  columnsJson: z.array(z.string()),
  sortJson: z.object({
    sortBy: z.string(),
    sortDir: z.enum(["asc", "desc"]),
  }),
  createdAt: z.string(),
});

export const createSavedViewBodySchema = z.object({
  name: z.string().trim().min(2).max(60),
  isShared: z.boolean().default(false),
  filtersJson: z.record(z.string(), z.unknown()).default({}),
  columnsJson: z.array(z.string()).min(1).max(20),
  sortJson: z.object({
    sortBy: z.string(),
    sortDir: z.enum(["asc", "desc"]),
  }),
});

export const leadsSinceQuerySchema = z.object({
  ts: z.string().trim().datetime({ offset: true }),
});

export const leadsSinceResponseSchema = z.object({
  count: z.number(),
  serverNow: z.string(),
});

export const csvPreviewRowSchema = z.object({
  rowNumber: z.number(),
  status: z.enum(["new", "duplicate", "invalid"]),
  reason: z.string().nullable(),
  fullName: z.string(),
  rawPhone: z.string().nullable(),
  phoneE164: z.string().nullable(),
  email: z.string().nullable(),
  locality: z.string().nullable(),
  projectName: z.string().nullable(),
  budgetMinInr: z.number().nullable(),
  budgetMaxInr: z.number().nullable(),
});

export const csvPreviewResponseSchema = z.object({
  totalRows: z.number(),
  delimiter: z.string(),
  headers: z.array(z.string()),
  mapping: z.record(z.string(), z.string().nullable().optional()),
  summary: z.object({
    newCount: z.number(),
    duplicateCount: z.number(),
    invalidCount: z.number(),
  }),
  rows: z.array(csvPreviewRowSchema),
});

export const csvConfirmResponseSchema = z.object({
  importedCount: z.number(),
  duplicateCount: z.number(),
  invalidCount: z.number(),
  errorReportCsv: z.string().nullable(),
});

export const csvExportBodySchema = z.object({
  reason: z.string().trim().min(3, "A reason is required to export CSV").max(300).refine(safeOptionalFreeText, "Do not enter personal data"),
  includeUnmasked: z.boolean().default(false),
  filters: z
    .object({
      q: z.string().trim().optional(),
      stage: leadStageSchema.optional(),
      source: leadSourceSchema.optional(),
      campaignId: z.string().uuid().optional(),
      projectId: z.string().uuid().optional(),
      ownerId: z.string().trim().optional(),
      locality: z.string().trim().optional(),
      tag: z.string().trim().optional(),
      dateFrom: z.string().trim().optional(),
      dateTo: z.string().trim().optional(),
    })
    .default({}),
});
