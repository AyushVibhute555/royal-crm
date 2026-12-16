import { and, eq, lt } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { integrationEvents, settings } from "../../db/schema/index.js";
import { recordAuditLog } from "../audit/service.js";

export const DEFAULT_INTEGRATION_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function getOrgIntegrationRetentionDays(orgId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(
      and(
        eq(settings.orgId, orgId),
        eq(settings.key, "integration_event_retention_days"),
      ),
    )
    .limit(1);

  if (row?.value && typeof row.value === "object" && "days" in row.value) {
    const days = Number((row.value as { days?: unknown }).days);
    if (Number.isInteger(days) && days >= 7 && days <= 365) {
      return days;
    }
  }
  return DEFAULT_INTEGRATION_RETENTION_DAYS;
}

/**
 * Purges expired `integration_events` rows containing webhook payloads older
 * than `integration_event_retention_days` (default 90). Exported for the M6 scheduler.
 */
export async function purgeExpiredIntegrationEvents(params: {
  orgId: string;
  now?: Date;
  actorUserId?: string;
  actorRole?: string;
}): Promise<{ deletedCount: number; retentionDays: number; cutoffIso: string }> {
  const db = getDb();
  const now = params.now ?? new Date();
  const retentionDays = await getOrgIntegrationRetentionDays(params.orgId);
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);

  const deleted = await db
    .delete(integrationEvents)
    .where(
      and(
        eq(integrationEvents.orgId, params.orgId),
        lt(integrationEvents.receivedAt, cutoff),
      ),
    )
    .returning({ id: integrationEvents.id });

  if (deleted.length > 0 && params.actorUserId) {
    await recordAuditLog({
      orgId: params.orgId,
      actorUserId: params.actorUserId,
      actorRole: params.actorRole ?? "system",
      action: "integration_events_purged",
      targetType: "integration_events",
      metadata: {
        deletedCount: deleted.length,
        retentionDays,
        cutoffIso: cutoff.toISOString(),
      },
    });
  }

  return {
    deletedCount: deleted.length,
    retentionDays,
    cutoffIso: cutoff.toISOString(),
  };
}
