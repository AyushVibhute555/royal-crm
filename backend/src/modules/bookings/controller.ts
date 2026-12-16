import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import {
  cancelBookingService,
  recordPaymentService,
  reversePaymentService,
} from "./payments.service.js";
import type {
  bookingIdParamsSchema,
  cancelBookingBodySchema,
  createBookingBodySchema,
  listBookingsQuerySchema,
  recordPaymentBodySchema,
  reversePaymentBodySchema,
  reversePaymentParamsSchema,
} from "./schemas.js";
import {
  createBookingService,
  getBookingDetailService,
  getBookingSettingsService,
  listBookingsService,
} from "./service.js";

export async function handleListBookings(
  request: FastifyRequest<{
    Querystring: z.infer<typeof listBookingsQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await listBookingsService(session.user, request.query);
  return reply.status(200).send(res);
}

export async function handleGetBookingSettings(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await getBookingSettingsService(session.user);
  return reply.status(200).send(res);
}

export async function handleGetBookingDetail(
  request: FastifyRequest<{
    Params: z.infer<typeof bookingIdParamsSchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await getBookingDetailService(
    session.user,
    request.params.bookingId,
  );
  return reply.status(200).send(res);
}

export async function handleCreateBooking(
  request: FastifyRequest<{
    Body: z.infer<typeof createBookingBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const rawHeader = request.headers["idempotency-key"];
  const headerKey = typeof rawHeader === "string" ? rawHeader : undefined;
  const result = await createBookingService(
    session.user,
    request.body,
    headerKey,
    getClientIp(request),
  );
  return reply.status(result.statusCode).send(result.detail);
}

export async function handleRecordPayment(
  request: FastifyRequest<{
    Params: z.infer<typeof bookingIdParamsSchema>;
    Body: z.infer<typeof recordPaymentBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await recordPaymentService(
    session.user,
    request.params.bookingId,
    request.body,
    getClientIp(request),
  );
  return reply.status(201).send(res);
}

export async function handleReversePayment(
  request: FastifyRequest<{
    Params: z.infer<typeof reversePaymentParamsSchema>;
    Body: z.infer<typeof reversePaymentBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await reversePaymentService(
    session.user,
    request.params.bookingId,
    request.params.paymentId,
    request.body,
    getClientIp(request),
  );
  return reply.status(201).send(res);
}

export async function handleCancelBooking(
  request: FastifyRequest<{
    Params: z.infer<typeof bookingIdParamsSchema>;
    Body: z.infer<typeof cancelBookingBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const res = await cancelBookingService(
    session.user,
    request.params.bookingId,
    request.body,
    getClientIp(request),
  );
  return reply.status(200).send(res);
}
