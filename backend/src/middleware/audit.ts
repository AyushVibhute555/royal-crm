import type { FastifyRequest } from "fastify";
import {
  recordAuditLog,
  type AuditAction,
} from "../modules/audit/service.js";
import type { AuthUserContext } from "./authz.js";

export function getClientIp(request: FastifyRequest): string | null {
  const xff = request.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim().length > 0) {
    return xff.split(",")[0]?.trim() ?? null;
  }
  return request.ip ?? null;
}

export async function auditUserAction(
  request: FastifyRequest,
  user: AuthUserContext,
  input: {
    action: AuditAction;
    targetType?: string;
    targetId?: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  if (!user.orgId) {
    return;
  }
  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    reason: input.reason ?? null,
    ipAddress: getClientIp(request),
    metadata: input.metadata ?? null,
  });
}
