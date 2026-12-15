import { getDb } from "@/server/db";
import { auditLogs } from "@/server/db/schema";

export type AuditAction =
  | "login"
  | "logout"
  | "lead_viewed"
  | "reveal"
  | "export"
  | "stage_change"
  | "assignment"
  | "role_change"
  | "setting_change"
  | "deletion_request"
  | "session_revoke";

export interface RecordAuditLogInput {
  orgId: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: AuditAction;
  targetType?: string | null;
  targetId?: string | null;
  reason?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    orgId: input.orgId,
    actorUserId: input.actorUserId ?? null,
    actorRole: input.actorRole ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    reason: input.reason ?? null,
    ipAddress: input.ipAddress ?? null,
    metadata: input.metadata ?? null,
  });
}
