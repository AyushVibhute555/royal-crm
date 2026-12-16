import { z } from "zod";

export const VISIT_OUTCOMES = [
  "scheduled",
  "attended",
  "no_show",
  "rescheduled",
  "cancelled",
] as const;

export const visitOutcomeSchema = z.enum(VISIT_OUTCOMES);

export const VISIT_PICKUP_POINTS = [
  "Hebbal Flyover",
  "Silk Board",
  "Whitefield Hope Farm",
  "Direct to Site",
  "Mysuru Ring Road Junction",
] as const;

export const VISIT_SLOT_LABELS = [
  "10:30 AM Morning Cab",
  "03:00 PM Afternoon Slot",
  "05:00 PM Sunset Drive",
] as const;

export const visitIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const visitLeadIdParamsSchema = z.object({
  leadId: z.string().uuid(),
});

export const listVisitsQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  outcome: visitOutcomeSchema.optional(),
  assignedToId: z.string().trim().optional(),
  groupTripId: z.string().trim().max(60).optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
});

export const createVisitBodySchema = z.object({
  leadId: z.string().uuid(),
  projectId: z.string().uuid(),
  scheduledAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), {
    message: "Invalid scheduledAt timestamp",
  }),
  slotLabel: z.string().trim().min(2).max(80),
  capacity: z.coerce.number().int().min(1).max(30).default(4),
  pickupPoint: z.string().trim().max(120).optional().nullable(),
  groupTripId: z.string().trim().max(60).optional().nullable(),
  vehicleNotes: z.string().trim().max(240).optional().nullable(),
  assignedToId: z.string().trim().optional().nullable(),
});

export const updateVisitOutcomeBodySchema = z.object({
  outcome: visitOutcomeSchema,
  scheduledAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), {
      message: "Invalid scheduledAt timestamp",
    })
    .optional(),
  slotLabel: z.string().trim().min(2).max(80).optional(),
  notes: z.string().trim().max(400).optional(),
});

export const createVisitFeedbackBodySchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  interestLevel: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(600).optional().nullable(),
});

export const visitFeedbackItemSchema = z.object({
  id: z.string().uuid(),
  rating: z.number().int(),
  interestLevel: z.string(),
  notes: z.string().nullable(),
  submittedByName: z.string().nullable(),
  createdAt: z.string(),
});

export const siteVisitItemSchema = z.object({
  id: z.string().uuid(),
  leadId: z.string().uuid(),
  leadName: z.string(),
  leadStage: z.string(),
  leadPhone: z.string().nullable(),
  isContactMasked: z.boolean(),
  projectId: z.string().uuid(),
  projectName: z.string(),
  assignedToId: z.string().nullable(),
  assignedToName: z.string().nullable(),
  scheduledAt: z.string(),
  istDate: z.string(),
  slotLabel: z.string(),
  capacity: z.number().int(),
  slotBookedCount: z.number().int(),
  pickupPoint: z.string().nullable(),
  groupTripId: z.string().nullable(),
  vehicleNotes: z.string().nullable(),
  outcome: visitOutcomeSchema,
  reminder24hSent: z.boolean(),
  reminder2hSent: z.boolean(),
  feedback: z.array(visitFeedbackItemSchema),
  createdAt: z.string(),
});

export const listVisitsResponseSchema = z.object({
  role: z.string(),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  countsByOutcome: z.object({
    scheduled: z.number().int(),
    attended: z.number().int(),
    no_show: z.number().int(),
    rescheduled: z.number().int(),
    cancelled: z.number().int(),
  }),
  items: z.array(siteVisitItemSchema),
});
