import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCancelBooking,
  handleCreateBooking,
  handleGetBookingDetail,
  handleGetBookingSettings,
  handleListBookings,
  handleRecordPayment,
  handleReversePayment,
} from "./controller.js";
import {
  bookingDetailResponseSchema,
  bookingIdParamsSchema,
  bookingSettingsResponseSchema,
  bookingsListResponseSchema,
  cancelBookingBodySchema,
  createBookingBodySchema,
  listBookingsQuerySchema,
  recordPaymentBodySchema,
  reversePaymentBodySchema,
  reversePaymentParamsSchema,
} from "./schemas.js";

export async function registerBookingsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/bookings/settings",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Booking templates, discount policy cap (bps), and terms template",
        response: { 200: bookingSettingsResponseSchema },
      },
    },
    handleGetBookingSettings,
  );

  typed.get(
    "/api/bookings",
    {
      schema: {
        tags: ["Bookings"],
        summary: "List bookings with KPIs, filters, and FIFO overdue calculation",
        querystring: listBookingsQuerySchema,
        response: { 200: bookingsListResponseSchema },
      },
    },
    handleListBookings,
  );

  typed.get(
    "/api/bookings/:bookingId",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Booking detail with schedule, append-only ledger, and documents",
        params: bookingIdParamsSchema,
        response: { 200: bookingDetailResponseSchema },
      },
    },
    handleGetBookingDetail,
  );

  typed.post(
    "/api/bookings",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Create booking atomically (Owner/Manager only; converts matching holds)",
        body: createBookingBodySchema,
        response: {
          200: bookingDetailResponseSchema,
          201: bookingDetailResponseSchema,
        },
      },
    },
    handleCreateBooking,
  );

  typed.post(
    "/api/bookings/:bookingId/payments",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Record append-only payment (Owner/Manager only; no cash option)",
        params: bookingIdParamsSchema,
        body: recordPaymentBodySchema,
        response: { 201: bookingDetailResponseSchema },
      },
    },
    handleRecordPayment,
  );

  typed.post(
    "/api/bookings/:bookingId/payments/:paymentId/reverse",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Create exact negative reversal entry for a payment (Owner only)",
        params: reversePaymentParamsSchema,
        body: reversePaymentBodySchema,
        response: { 201: bookingDetailResponseSchema },
      },
    },
    handleReversePayment,
  );

  typed.post(
    "/api/bookings/:bookingId/cancel",
    {
      schema: {
        tags: ["Bookings"],
        summary: "Cancel booking, restore unit to Available, leave payments untouched (Owner only)",
        params: bookingIdParamsSchema,
        body: cancelBookingBodySchema,
        response: { 200: bookingDetailResponseSchema },
      },
    },
    handleCancelBooking,
  );
}
