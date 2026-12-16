import { z } from "zod";

export const eventIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const publicEventIdParamsSchema = z.object({
  eventId: z.string().uuid(),
});

export const createEventBodySchema = z.object({
  title: z.string().trim().min(3).max(160),
  projectId: z.string().uuid().optional().nullable(),
  campaignId: z.string().uuid().optional().nullable(),
  venue: z.string().trim().min(2).max(180),
  city: z.string().trim().min(2).max(100),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional().nullable(),
  capacity: z.coerce.number().int().min(1).max(5000).default(100),
  budgetInr: z.coerce.number().int().min(0).max(500_000_000).default(0),
  createLandingPage: z.boolean().default(true),
});

export const registerAttendeeBodySchema = z.object({
  attendeeName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(25),
  leadId: z.string().uuid().optional().nullable(),
});

export const staffCheckInBodySchema = z
  .object({
    registrationId: z.string().uuid().optional(),
    qrToken: z.string().trim().min(4).max(60).optional(),
  })
  .refine((v) => Boolean(v.registrationId || v.qrToken), {
    message: "Provide registrationId or qrToken",
  });

export const publicCheckinLookupBodySchema = z.object({
  query: z.string().trim().min(3).max(80),
});

export const publicCheckinConfirmBodySchema = z
  .object({
    registrationId: z.string().uuid().optional(),
    qrToken: z.string().trim().min(4).max(60).optional(),
  })
  .refine((v) => Boolean(v.registrationId || v.qrToken), {
    message: "Provide registrationId or qrToken",
  });

export const eventRoiSchema = z.object({
  budgetInr: z.number().int(),
  registrationsCount: z.number().int(),
  checkedInCount: z.number().int(),
  attendancePct: z.number().nullable(),
  attributedVisitsCount: z.number().int(),
  attributedBookingsCount: z.number().int(),
  costPerRegistrationInr: z.number().int().nullable(),
  costPerAttendeeInr: z.number().int().nullable(),
  costPerVisitInr: z.number().int().nullable(),
  costPerBookingInr: z.number().int().nullable(),
});

export const eventSummaryItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  venue: z.string(),
  city: z.string(),
  startsAt: z.string(),
  endsAt: z.string().nullable(),
  capacity: z.number().int(),
  projectId: z.string().uuid().nullable(),
  projectName: z.string().nullable(),
  campaignId: z.string().uuid().nullable(),
  campaignName: z.string().nullable(),
  landingPageId: z.string().uuid().nullable(),
  landingPageSlug: z.string().nullable(),
  landingPagePublished: z.boolean(),
  roi: eventRoiSchema,
  createdAt: z.string(),
});

export const listEventsResponseSchema = z.object({
  items: z.array(eventSummaryItemSchema),
  total: z.number().int(),
});

export const eventRegistrationItemSchema = z.object({
  id: z.string().uuid(),
  eventId: z.string().uuid(),
  leadId: z.string().uuid().nullable(),
  attendeeName: z.string(),
  phoneDisplay: z.string(),
  phoneMasked: z.boolean(),
  qrToken: z.string(),
  checkedInAt: z.string().nullable(),
  createdAt: z.string(),
});

export const eventDetailResponseSchema = z.object({
  event: eventSummaryItemSchema,
  registrations: z.array(eventRegistrationItemSchema),
  registrationsTruncated: z.boolean(),
  checkinPath: z.string(),
});

export const createEventResponseSchema = z.object({
  event: eventSummaryItemSchema,
  landingPageAutoCreated: z.boolean(),
  landingPagePublished: z.boolean(),
  landingPageNote: z.string().nullable(),
});

export const registerAttendeeResponseSchema = z.object({
  registration: eventRegistrationItemSchema,
});

export const staffCheckInResponseSchema = z.object({
  ok: z.boolean(),
  alreadyCheckedIn: z.boolean(),
  registration: eventRegistrationItemSchema,
});

export const publicEventInfoResponseSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  venue: z.string(),
  city: z.string(),
  startsAt: z.string(),
  endsAt: z.string().nullable(),
  capacity: z.number().int(),
  registeredCount: z.number().int(),
  checkedInCount: z.number().int(),
  projectName: z.string().nullable(),
  reraLine: z.string().nullable(),
  isEnded: z.boolean(),
});

export const publicCheckinLookupItemSchema = z.object({
  registrationId: z.string().uuid(),
  attendeeName: z.string(),
  phoneMasked: z.string(),
  checkedInAt: z.string().nullable(),
});

export const publicCheckinLookupResponseSchema = z.object({
  matches: z.array(publicCheckinLookupItemSchema),
});

export const publicCheckinConfirmResponseSchema = z.object({
  ok: z.boolean(),
  alreadyCheckedIn: z.boolean(),
  attendeeName: z.string(),
  phoneMasked: z.string(),
  checkedInAt: z.string(),
});
