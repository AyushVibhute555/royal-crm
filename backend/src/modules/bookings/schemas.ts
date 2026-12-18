import { z } from "zod";
import {
  isSafeReferenceNo,
  SAFE_REFERENCE_REGEX,
  safeFreeTextReason,
} from "../governance/pii.js";

export const uuidSchema = z.string().uuid();
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date string");

export const assetTypeSchema = z.enum(["plot", "parcel"]);
export const bookingStatusSchema = z.enum(["confirmed", "cancelled"]);
export const paymentModeSchema = z.enum([
  "upi",
  "neft_rtgs",
  "cheque",
  "card",
  "other",
]);
export const scheduleTemplateIdSchema = z.enum([
  "full_30d",
  "phased",
  "loan_assisted",
  "custom",
]);

export const bookingIdParamsSchema = z.object({
  bookingId: uuidSchema,
});

export const reversePaymentParamsSchema = z.object({
  bookingId: uuidSchema,
  paymentId: uuidSchema,
});

export const listBookingsQuerySchema = z.object({
  status: bookingStatusSchema.optional(),
  projectId: uuidSchema.optional(),
  leadId: uuidSchema.optional(),
  overdue: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === "true" ? true : v === "false" ? false : undefined)),
  q: z.string().trim().max(120).optional(),
  dateFrom: dateOnlySchema.optional(),
  dateTo: dateOnlySchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const milestoneInputSchema = z.object({
  milestoneName: z.string().trim().min(1).max(120),
  dueDate: dateOnlySchema,
  amountInr: z.number().int().positive(),
});

export const createBookingBodySchema = z.object({
  assetType: assetTypeSchema,
  assetId: uuidSchema,
  leadId: uuidSchema,
  discountInr: z.number().int().min(0).default(0),
  discountReason: z.string().trim().max(300).refine(safeFreeTextReason, "Do not enter personal data").optional(),
  scheduleTemplate: scheduleTemplateIdSchema.default("phased"),
  tokenAmountInr: z.number().int().positive().optional(),
  milestones: z.array(milestoneInputSchema).min(1).max(24).optional(),
  tokenPayment: z
    .object({
      paymentMode: paymentModeSchema,
      referenceNo: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .regex(SAFE_REFERENCE_REGEX, "Reference number contains invalid characters")
        .refine(isSafeReferenceNo, "Do not enter personal data"),
      paidAt: z.string().datetime({ offset: true }).optional(),
    })
    .optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const recordPaymentBodySchema = z.object({
  amountInr: z.number().int().positive(),
  paymentMode: paymentModeSchema,
  referenceNo: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(SAFE_REFERENCE_REGEX, "Reference number contains invalid characters")
    .refine(isSafeReferenceNo, "Do not enter personal data"),
  paidAt: z.string().datetime({ offset: true }).optional(),
  installmentId: uuidSchema.optional(),
});

export const reversePaymentBodySchema = z.object({
  reason: z.string().trim().min(3, "A reason is required to reverse a payment").max(300).refine(safeFreeTextReason, "Do not enter personal data"),
});

export const cancelBookingBodySchema = z.object({
  reason: z.string().trim().min(3, "A cancellation reason is required").max(300).refine(safeFreeTextReason, "Do not enter personal data"),
});

export const installmentResponseSchema = z.object({
  id: z.string().uuid(),
  sortOrder: z.number().int(),
  milestoneName: z.string(),
  dueDate: z.string(),
  amountInr: z.number(),
  paidInr: z.number(),
  remainingInr: z.number(),
  status: z.enum(["paid", "partial", "pending", "overdue"]),
});

export const paymentLedgerRowSchema = z.object({
  id: z.string().uuid(),
  installmentId: z.string().uuid().nullable(),
  entryType: z.enum(["payment", "reversal"]),
  reversesPaymentId: z.string().uuid().nullable(),
  isReversed: z.boolean(),
  amountInr: z.number(),
  paymentMode: paymentModeSchema,
  referenceNo: z.string(),
  reason: z.string().nullable(),
  paidAt: z.string(),
  recordedById: z.string().nullable(),
  recordedByName: z.string().nullable(),
  createdAt: z.string(),
});

export const bookingSummaryRowSchema = z.object({
  id: z.string().uuid(),
  bookingNumber: z.string(),
  status: bookingStatusSchema,
  assetType: assetTypeSchema,
  projectId: z.string().uuid(),
  projectName: z.string(),
  unitId: z.string().uuid().nullable(),
  unitLabel: z.string(),
  leadId: z.string().uuid(),
  leadName: z.string(),
  leadPhone: z.string().nullable(),
  leadEmail: z.string().nullable(),
  ownerId: z.string().nullable(),
  ownerName: z.string().nullable(),
  basePriceInr: z.number(),
  discountInr: z.number(),
  agreedPriceInr: z.number(),
  tokenAmountInr: z.number(),
  collectedInr: z.number(),
  reversedInr: z.number(),
  netPaidInr: z.number(),
  outstandingInr: z.number(),
  overdueInr: z.number(),
  nextDueDate: z.string().nullable(),
  nextDueAmountInr: z.number().nullable(),
  isOverdue: z.boolean(),
  bookedAt: z.string(),
});

export const bookingsListResponseSchema = z.object({
  role: z.string(),
  serverDateIST: z.string(),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  kpis: z.object({
    confirmedCount: z.number().int(),
    overdueCount: z.number().int(),
    totalBookedValueInr: z.number(),
    totalCollectedInr: z.number(),
    totalOutstandingInr: z.number(),
    totalOverdueInr: z.number(),
  }),
  items: z.array(bookingSummaryRowSchema),
});

export const bookingDetailResponseSchema = z.object({
  role: z.string(),
  serverDateIST: z.string(),
  replayed: z.boolean().optional(),
  booking: bookingSummaryRowSchema.extend({
    discountReason: z.string().nullable(),
    scheduleTemplate: z.string(),
    reraLine: z.string(),
    projectCity: z.string(),
    projectLocality: z.string(),
    unitAreaSqft: z.number(),
    unitFacing: z.string().nullable(),
    unitRatePerSqft: z.number(),
    cancelledAt: z.string().nullable(),
    cancelledByName: z.string().nullable(),
    cancelReason: z.string().nullable(),
    bookedByName: z.string().nullable(),
    refundNotice: z.string(),
  }),
  installments: z.array(installmentResponseSchema),
  payments: z.array(paymentLedgerRowSchema),
  documents: z.array(
    z.object({
      id: z.string().uuid(),
      documentNumber: z.string(),
      documentType: z.string(),
      title: z.string(),
      isSample: z.boolean(),
      generatedAt: z.string(),
      generatedByName: z.string().nullable(),
    }),
  ),
});

export const bookingSettingsResponseSchema = z.object({
  bookingNumberPrefix: z.string(),
  managerDiscountCapBps: z.number().int(),
  costSheetValidityDays: z.number().int(),
  scheduleTemplatesNote: z.string(),
  scheduleTemplates: z.array(
    z.object({
      id: z.enum(["full_30d", "phased", "loan_assisted"]),
      name: z.string(),
      description: z.string(),
      isEditableTemplate: z.boolean(),
      milestones: z.array(
        z.object({
          milestoneName: z.string(),
          percentBps: z.number().int(),
          offsetDays: z.number().int(),
        }),
      ),
    }),
  ),
  bookingAckTerms: z.object({
    isTemplate: z.boolean(),
    notice: z.string(),
    clauses: z.array(z.string()),
  }),
  allowedPaymentModes: z.array(paymentModeSchema),
  excludedModesNotice: z.string(),
});
