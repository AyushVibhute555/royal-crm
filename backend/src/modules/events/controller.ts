import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import {
  confirmPublicCheckin,
  getPublicEventCheckinInfo,
  lookupPublicRegistrations,
} from "./public-checkin.service.js";
import type {
  createEventBodySchema,
  eventIdParamsSchema,
  publicCheckinConfirmBodySchema,
  publicCheckinLookupBodySchema,
  publicEventIdParamsSchema,
  registerAttendeeBodySchema,
  staffCheckInBodySchema,
} from "./schemas.js";
import {
  createEventService,
  getEventDetailService,
  listEventsService,
  registerEventAttendeeService,
  staffCheckInService,
} from "./service.js";

export async function handleListEvents(req: FastifyRequest, reply: FastifyReply) {
  const session = await requireSession(req);
  const res = await listEventsService(session.user);
  return reply.send(res);
}

export async function handleCreateEvent(
  req: FastifyRequest<{ Body: z.infer<typeof createEventBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(req);
  const res = await createEventService(session.user, req.body, getClientIp(req));
  return reply.code(201).send(res);
}

export async function handleGetEventDetail(
  req: FastifyRequest<{ Params: z.infer<typeof eventIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(req);
  const res = await getEventDetailService(session.user, req.params.id);
  return reply.send(res);
}

export async function handleRegisterEventAttendee(
  req: FastifyRequest<{
    Params: z.infer<typeof eventIdParamsSchema>;
    Body: z.infer<typeof registerAttendeeBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(req);
  const res = await registerEventAttendeeService(
    session.user,
    req.params.id,
    req.body,
    getClientIp(req),
  );
  return reply.code(201).send(res);
}

export async function handleStaffCheckIn(
  req: FastifyRequest<{
    Params: z.infer<typeof eventIdParamsSchema>;
    Body: z.infer<typeof staffCheckInBodySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(req);
  const res = await staffCheckInService(
    session.user,
    req.params.id,
    req.body,
    getClientIp(req),
  );
  return reply.send(res);
}

export async function handleGetPublicEventInfo(
  req: FastifyRequest<{ Params: z.infer<typeof publicEventIdParamsSchema> }>,
  reply: FastifyReply,
) {
  reply.header("Cache-Control", "no-store");
  const res = await getPublicEventCheckinInfo(req.params.eventId);
  return reply.send(res);
}

export async function handlePublicCheckinLookup(
  req: FastifyRequest<{
    Params: z.infer<typeof publicEventIdParamsSchema>;
    Body: z.infer<typeof publicCheckinLookupBodySchema>;
  }>,
  reply: FastifyReply,
) {
  reply.header("Cache-Control", "no-store");
  const res = await lookupPublicRegistrations(req.params.eventId, req.body.query);
  return reply.send(res);
}

export async function handlePublicCheckinConfirm(
  req: FastifyRequest<{
    Params: z.infer<typeof publicEventIdParamsSchema>;
    Body: z.infer<typeof publicCheckinConfirmBodySchema>;
  }>,
  reply: FastifyReply,
) {
  reply.header("Cache-Control", "no-store");
  const res = await confirmPublicCheckin(req.params.eventId, req.body);
  return reply.send(res);
}
