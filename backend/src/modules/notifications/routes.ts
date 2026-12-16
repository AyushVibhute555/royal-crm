import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleListNotifications,
  handleMarkAllNotificationsRead,
  handleMarkNotificationRead,
} from "./controller.js";
import {
  notificationIdParamsSchema,
  notificationsListResponseSchema,
} from "./schemas.js";

export async function registerNotificationsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/notifications",
    {
      schema: {
        tags: ["Notifications"],
        summary: "List authenticated user's notifications and unread count",
        response: { 200: notificationsListResponseSchema },
      },
    },
    handleListNotifications,
  );

  typed.post(
    "/api/notifications/:id/read",
    {
      schema: {
        tags: ["Notifications"],
        summary: "Mark single notification as read",
        params: notificationIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleMarkNotificationRead,
  );

  typed.post(
    "/api/notifications/read-all",
    {
      schema: {
        tags: ["Notifications"],
        summary: "Mark all unread notifications as read",
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleMarkAllNotificationsRead,
  );
}
