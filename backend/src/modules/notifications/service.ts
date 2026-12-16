import { and, count, desc, eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { notifications } from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";

function assertOrgUser(user: AuthUserContext): string {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  return user.orgId;
}

export async function listMyNotificationsService(user: AuthUserContext) {
  const orgId = assertOrgUser(user);
  const db = getDb();

  const [[unreadRow], rows] = await Promise.all([
    db
      .select({ value: count() })
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          eq(notifications.userId, user.id),
          eq(notifications.isRead, false),
        ),
      ),
    db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          eq(notifications.userId, user.id),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(30),
  ]);

  return {
    unreadCount: Number(unreadRow?.value ?? 0),
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      linkUrl: r.linkUrl,
      isRead: r.isRead,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function markNotificationReadService(
  user: AuthUserContext,
  notificationId: string,
) {
  const orgId = assertOrgUser(user);
  const db = getDb();
  const [updated] = await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.orgId, orgId),
        eq(notifications.userId, user.id),
      ),
    )
    .returning({ id: notifications.id });

  if (!updated) {
    throw new AuthorizationError("Notification not found", 404);
  }
  return { ok: true };
}

export async function markAllNotificationsReadService(user: AuthUserContext) {
  const orgId = assertOrgUser(user);
  const db = getDb();
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.orgId, orgId),
        eq(notifications.userId, user.id),
        eq(notifications.isRead, false),
      ),
    );
  return { ok: true };
}
