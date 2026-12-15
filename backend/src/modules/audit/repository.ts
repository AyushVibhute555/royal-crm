import { desc, eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { auditLogs, users } from "../../db/schema/index.js";

export async function findRecentAuditLogs(params: {
  orgId: string | null;
  limit: number;
}) {
  const db = getDb();
  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      actorRole: auditLogs.actorRole,
      actorName: users.name,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      reason: auditLogs.reason,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorUserId, users.id))
    .where(params.orgId ? eq(auditLogs.orgId, params.orgId) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(params.limit);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}
