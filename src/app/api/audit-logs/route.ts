import { NextResponse, type NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { auditLogs, users } from "@/server/db/schema";
import { getApiAuthUser, jsonAuthError } from "@/server/authz/api";
import { assertRole } from "@/server/authz/permissions";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export async function GET(request: NextRequest) {
  try {
    const user = assertRole(await getApiAuthUser(), ["owner_admin", "manager"]);

    const parsed = querySchema.safeParse({
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    });
    const limit = parsed.success ? parsed.data.limit : 10;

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
      .where(user.orgId ? eq(auditLogs.orgId, user.orgId) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);

    return NextResponse.json({
      items: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonAuthError(error);
  }
}
