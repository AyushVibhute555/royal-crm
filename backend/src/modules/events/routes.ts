import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCreateEvent,
  handleGetEventDetail,
  handleGetPublicEventInfo,
  handleListEvents,
  handlePublicCheckinConfirm,
  handlePublicCheckinLookup,
  handleRegisterEventAttendee,
  handleStaffCheckIn,
} from "./controller.js";
import {
  createEventBodySchema,
  createEventResponseSchema,
  eventDetailResponseSchema,
  eventIdParamsSchema,
  listEventsResponseSchema,
  publicCheckinConfirmBodySchema,
  publicCheckinConfirmResponseSchema,
  publicCheckinLookupBodySchema,
  publicCheckinLookupResponseSchema,
  publicEventIdParamsSchema,
  publicEventInfoResponseSchema,
  registerAttendeeBodySchema,
  registerAttendeeResponseSchema,
  staffCheckInBodySchema,
  staffCheckInResponseSchema,
} from "./schemas.js";

export async function registerEventsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  // CRM routes
  typed.get(
    "/api/events",
    {
      schema: {
        tags: ["Events"],
        summary: "List events & exhibitions with ROI metrics",
        response: { 200: listEventsResponseSchema },
      },
    },
    handleListEvents,
  );

  typed.post(
    "/api/events",
    {
      schema: {
        tags: ["Events"],
        summary: "Create event and optional linked landing page (Owner/Manager/Marketing)",
        body: createEventBodySchema,
        response: { 201: createEventResponseSchema },
      },
    },
    handleCreateEvent,
  );

  typed.get(
    "/api/events/:id",
    {
      schema: {
        tags: ["Events"],
        summary: "Get event detail, ROI breakdown, and registrations",
        params: eventIdParamsSchema,
        response: { 200: eventDetailResponseSchema },
      },
    },
    handleGetEventDetail,
  );

  typed.post(
    "/api/events/:id/registrations",
    {
      schema: {
        tags: ["Events"],
        summary: "Register attendee for event with QR pass token",
        params: eventIdParamsSchema,
        body: registerAttendeeBodySchema,
        response: { 201: registerAttendeeResponseSchema },
      },
    },
    handleRegisterEventAttendee,
  );

  typed.post(
    "/api/events/:id/checkin",
    {
      schema: {
        tags: ["Events"],
        summary: "Staff check-in by registrationId or qrToken",
        params: eventIdParamsSchema,
        body: staffCheckInBodySchema,
        response: { 200: staffCheckInResponseSchema },
      },
    },
    handleStaffCheckIn,
  );

  // Public Event Check-In routes (no session, rate-limited, zero unmasked PII)
  typed.get(
    "/api/public/checkin/:eventId",
    {
      schema: {
        tags: ["Public"],
        summary: "Public event check-in header & RERA info (no PII)",
        params: publicEventIdParamsSchema,
        response: { 200: publicEventInfoResponseSchema },
      },
    },
    handleGetPublicEventInfo,
  );

  typed.post(
    "/api/public/checkin/:eventId/lookup",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: (req) => `evt-lookup:${req.ip}`,
        },
      },
      schema: {
        tags: ["Public"],
        summary: "Search event registration with masked phone output",
        params: publicEventIdParamsSchema,
        body: publicCheckinLookupBodySchema,
        response: { 200: publicCheckinLookupResponseSchema },
      },
    },
    handlePublicCheckinLookup,
  );

  typed.post(
    "/api/public/checkin/:eventId/confirm",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: (req) => `evt-confirm:${req.ip}`,
        },
      },
      schema: {
        tags: ["Public"],
        summary: "Idempotent public QR / ticket check-in confirmation",
        params: publicEventIdParamsSchema,
        body: publicCheckinConfirmBodySchema,
        response: { 200: publicCheckinConfirmResponseSchema },
      },
    },
    handlePublicCheckinConfirm,
  );
}
