import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { requireSession } from "../../middleware/session.js";
import type { notificationIdParamsSchema } from "./schemas.js";
import {
  listMyNotificationsService,
  markAllNotificationsReadService,
  markNotificationReadService,
} from "./service.js";

export async function handleListNotifications(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await listMyNotificationsService(session.user));
}

export async function handleMarkNotificationRead(
  request: FastifyRequest<{ Params: z.infer<typeof notificationIdParamsSchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await markNotificationReadService(session.user, request.params.id));
}

export async function handleMarkAllNotificationsRead(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  return reply
    .status(200)
    .send(await markAllNotificationsReadService(session.user));
}
