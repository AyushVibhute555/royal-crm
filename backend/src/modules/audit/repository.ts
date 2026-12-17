import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { auditLogs, users } from "../../db/schema/index.js";

export async function findRecentAuditLogs(params: {
  orgId: string | null;
  page: number;
  limit: number;
  actorId?: string;
  action?: string;
  targetType?: string;
  targetId?: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const start = params.startDate ? new Date(`${params.startDate}T00:00:00.000Z`) : null;
  const end = params.endDate ? new Date(`${params.endDate}T23:59:59.999Z`) : null;
  const where = and(
    params.orgId ? eq(auditLogs.orgId, params.orgId) : undefined,
    params.actorId ? eq(auditLogs.actorUserId, params.actorId) : undefined,
    params.action ? eq(auditLogs.action, params.action) : undefined,
    params.targetType ? eq(auditLogs.targetType, params.targetType) : undefined,
    params.targetId ? eq(auditLogs.targetId, params.targetId) : undefined,
    start ? gte(auditLogs.createdAt, start) : undefined,
    end ? lte(auditLogs.createdAt, end) : undefined,
  );
  const [countRow] = await db.select({ count: sql<number>`count(*)::int` })
    .from(auditLogs).where(where);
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
    .where(where)
    .orderBy(desc(auditLogs.createdAt))
    .offset((params.page - 1) * params.limit)
    .limit(params.limit);

  return {
    items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    total: Number(countRow?.count ?? 0),
  };
}
