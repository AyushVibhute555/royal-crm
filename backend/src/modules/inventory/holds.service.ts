import { and, count, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  inventoryHolds,
  leadEvents,
  leads,
  parcels,
  plots,
  settings,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";

const DEFAULT_HOLD_HOURS = 48;
const MAX_HOLD_HOURS = 168; // 7 days
const MAX_AGENT_HOLDS = 3;

async function getOrgHoldSettings(orgId: string) {
  const db = getDb();
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(eq(settings.orgId, orgId));

  const readNumber = (key: string, subKey: string, fallback: number): number => {
    const row = rows.find((r) => r.key === key);
    if (
      row &&
      row.value &&
      typeof row.value === "object" &&
      subKey in row.value &&
      typeof (row.value as Record<string, unknown>)[subKey] === "number"
    ) {
      return (row.value as Record<string, number>)[subKey]!;
    }
    return fallback;
  };

  return {
    defaultHoldHours: readNumber("default_hold_hours", "hours", DEFAULT_HOLD_HOURS),
    maxHoldHours: readNumber("max_hold_hours", "hours", MAX_HOLD_HOURS),
    maxAgentHolds: readNumber("max_agent_holds", "limit", MAX_AGENT_HOLDS),
  };
}

/**
 * Releases expired holds idempotently via conditional `UPDATE ... RETURNING`
 * inside a transaction so concurrent readers / M6 scheduler emit at most one
 * `hold_expired` audit entry and lead event per hold.
 */
export async function releaseExpiredHolds(orgId?: string): Promise<number> {
  const db = getDb();
  const now = new Date();

  const expiredRows = await db.transaction(async (tx) => {
    const whereCond = orgId
      ? and(
          eq(inventoryHolds.orgId, orgId),
          isNull(inventoryHolds.releasedAt),
          lte(inventoryHolds.expiresAt, now),
        )
      : and(isNull(inventoryHolds.releasedAt), lte(inventoryHolds.expiresAt, now));

    const updated = await tx
      .update(inventoryHolds)
      .set({ releasedAt: now, releaseReason: "expired" })
      .where(whereCond)
      .returning();

    if (updated.length === 0) {
      return [];
    }

    for (const hold of updated) {
      if (hold.assetType === "plot" && hold.plotId) {
        await tx
          .update(plots)
          .set({
            status: "available",
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
            updatedAt: now,
          })
          .where(and(eq(plots.id, hold.plotId), eq(plots.status, "hold")));
      } else if (hold.assetType === "parcel" && hold.parcelId) {
        await tx
          .update(parcels)
          .set({
            status: "available",
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
            updatedAt: now,
          })
          .where(and(eq(parcels.id, hold.parcelId), eq(parcels.status, "hold")));
      }

      await tx.insert(leadEvents).values({
        orgId: hold.orgId,
        leadId: hold.leadId,
        actorId: null,
        eventType: "hold_expired",
        summary: `${hold.assetType === "plot" ? "Plot" : "Parcel"} hold expired after timer elapsed`,
        metadata: {
          holdId: hold.id,
          assetType: hold.assetType,
          assetId: hold.plotId ?? hold.parcelId,
        },
      });
    }

    return updated;
  });

  for (const hold of expiredRows) {
    await recordAuditLog({
      orgId: hold.orgId,
      actorUserId: hold.heldByUserId,
      actorRole: null,
      action: "hold_expired",
      targetType: hold.assetType,
      targetId: hold.plotId ?? hold.parcelId,
      reason: "Hold timer elapsed (auto-released)",
      metadata: { holdId: hold.id, leadId: hold.leadId },
    });
  }

  return expiredRows.length;
}

export async function createHoldService(
  user: AuthUserContext,
  body: { assetType: "plot" | "parcel"; assetId: string; leadId: string },
  ipAddress: string | null,
) {
  if (user.role === "marketing" || !user.orgId) {
    throw new AuthorizationError(
      "Marketing users cannot place inventory holds",
      403,
    );
  }
  const orgId = user.orgId;
  const cfg = await getOrgHoldSettings(orgId);

  // Lazy cleanup of expired holds before checking active quotas
  await releaseExpiredHolds(orgId);

  const db = getDb();
  const [targetLead] = await db
    .select({
      id: leads.id,
      ownerId: leads.ownerId,
      stage: leads.stage,
      interestedPlotIds: leads.interestedPlotIds,
    })
    .from(leads)
    .where(and(eq(leads.id, body.leadId), eq(leads.orgId, orgId)))
    .limit(1);

  if (!targetLead) {
    throw new AuthorizationError("Lead not found", 404);
  }
  if (user.role === "agent" && targetLead.ownerId !== user.id) {
    throw new AuthorizationError(
      "Agents can only place holds for leads assigned to them",
      403,
    );
  }
  if (targetLead.stage === "lost" || targetLead.stage === "booked") {
    throw new AuthorizationError(
      `Cannot hold inventory for a lead in "${targetLead.stage}" stage`,
      400,
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + cfg.defaultHoldHours * 3_600_000);

  const createdHold = await db.transaction(async (tx) => {
    if (user.role === "agent") {
      // Serialize concurrent hold requests per agent so active count cannot race past limit
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`);
      const [activeCountRow] = await tx
        .select({ value: count() })
        .from(inventoryHolds)
        .where(
          and(
            eq(inventoryHolds.orgId, orgId),
            eq(inventoryHolds.heldByUserId, user.id),
            isNull(inventoryHolds.releasedAt),
            gt(inventoryHolds.expiresAt, now),
          ),
        );
      if (Number(activeCountRow?.value ?? 0) >= cfg.maxAgentHolds) {
        throw new AuthorizationError(
          `Agents may hold at most ${cfg.maxAgentHolds} active units at a time`,
          409,
        );
      }
    }

    let unitCode: string;
    if (body.assetType === "plot") {
      const lockRes = await tx.execute<{
        id: string;
        status: string;
        plot_number: string;
        hold_expires_at: Date | null;
      }>(
        sql`SELECT id, status, plot_number, hold_expires_at FROM plots WHERE id = ${body.assetId} AND org_id = ${orgId} FOR UPDATE`,
      );
      const locked = lockRes.rows[0];
      if (!locked) {
        throw new AuthorizationError("Plot not found", 404);
      }
      if (locked.status !== "available") {
        throw new AuthorizationError(
          `Plot ${locked.plot_number} is currently ${locked.status} and cannot be held`,
          409,
        );
      }
      unitCode = locked.plot_number;

      await tx
        .update(plots)
        .set({
          status: "hold",
          holdLeadId: targetLead.id,
          heldByUserId: user.id,
          holdExpiresAt: expiresAt,
          updatedAt: now,
        })
        .where(eq(plots.id, body.assetId));

      if (!targetLead.interestedPlotIds.includes(body.assetId)) {
        await tx
          .update(leads)
          .set({
            interestedPlotIds: [...targetLead.interestedPlotIds, body.assetId],
            lastActivityAt: now,
            updatedAt: now,
          })
          .where(eq(leads.id, targetLead.id));
      }
    } else {
      const lockRes = await tx.execute<{
        id: string;
        status: string;
        parcel_code: string;
      }>(
        sql`SELECT id, status, parcel_code FROM parcels WHERE id = ${body.assetId} AND org_id = ${orgId} FOR UPDATE`,
      );
      const locked = lockRes.rows[0];
      if (!locked) {
        throw new AuthorizationError("Parcel not found", 404);
      }
      if (locked.status !== "available") {
        throw new AuthorizationError(
          `Parcel ${locked.parcel_code} is currently ${locked.status} and cannot be held`,
          409,
        );
      }
      unitCode = locked.parcel_code;

      await tx
        .update(parcels)
        .set({
          status: "hold",
          holdLeadId: targetLead.id,
          heldByUserId: user.id,
          holdExpiresAt: expiresAt,
          updatedAt: now,
        })
        .where(eq(parcels.id, body.assetId));
    }

    const [inserted] = await tx
      .insert(inventoryHolds)
      .values({
        orgId,
        assetType: body.assetType,
        plotId: body.assetType === "plot" ? body.assetId : null,
        parcelId: body.assetType === "parcel" ? body.assetId : null,
        leadId: targetLead.id,
        heldByUserId: user.id,
        expiresAt,
      })
      .returning();

    await tx.insert(leadEvents).values({
      orgId,
      leadId: targetLead.id,
      actorId: user.id,
      eventType: "plot_held",
      summary: `Placed ${cfg.defaultHoldHours}h hold on ${body.assetType} ${unitCode}`,
      metadata: {
        holdId: inserted!.id,
        assetType: body.assetType,
        assetId: body.assetId,
        unitCode,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return { hold: inserted!, unitCode };
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "hold_created",
    targetType: body.assetType,
    targetId: body.assetId,
    ipAddress,
    metadata: {
      holdId: createdHold.hold.id,
      leadId: targetLead.id,
      unitCode: createdHold.unitCode,
      expiresAt: expiresAt.toISOString(),
    },
  });

  return {
    ok: true,
    holdId: createdHold.hold.id,
    assetType: body.assetType,
    assetId: body.assetId,
    status: "hold" as const,
    expiresAt: expiresAt.toISOString(),
    serverNow: now.toISOString(),
  };
}

export async function releaseHoldService(
  user: AuthUserContext,
  holdId: string,
  reason: string | undefined,
  ipAddress: string | null,
) {
  if (user.role === "marketing" || !user.orgId) {
    throw new AuthorizationError(
      "Marketing users cannot modify inventory holds",
      403,
    );
  }
  const orgId = user.orgId;
  const db = getDb();
  const now = new Date();

  const released = await db.transaction(async (tx) => {
    const [hold] = await tx
      .select()
      .from(inventoryHolds)
      .where(
        and(
          eq(inventoryHolds.id, holdId),
          eq(inventoryHolds.orgId, orgId),
          isNull(inventoryHolds.releasedAt),
        ),
      )
      .limit(1);

    if (!hold) {
      throw new AuthorizationError("Active hold not found", 404);
    }
    if (user.role === "agent" && hold.heldByUserId !== user.id) {
      throw new AuthorizationError(
        "Only the advisor holding this unit or a manager/owner can release it",
        403,
      );
    }

    await tx
      .update(inventoryHolds)
      .set({
        releasedAt: now,
        releaseReason: reason?.trim() || "released_manually",
      })
      .where(eq(inventoryHolds.id, hold.id));

    if (hold.assetType === "plot" && hold.plotId) {
      await tx
        .update(plots)
        .set({
          status: "available",
          holdLeadId: null,
          heldByUserId: null,
          holdExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(plots.id, hold.plotId));
    } else if (hold.assetType === "parcel" && hold.parcelId) {
      await tx
        .update(parcels)
        .set({
          status: "available",
          holdLeadId: null,
          heldByUserId: null,
          holdExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(parcels.id, hold.parcelId));
    }

    await tx.insert(leadEvents).values({
      orgId,
      leadId: hold.leadId,
      actorId: user.id,
      eventType: "hold_released",
      summary: `Released ${hold.assetType} hold${reason?.trim() ? `: ${reason.trim()}` : ""}`,
      metadata: {
        holdId: hold.id,
        assetType: hold.assetType,
        assetId: hold.plotId ?? hold.parcelId,
      },
    });

    return hold;
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "hold_released",
    targetType: released.assetType,
    targetId: released.plotId ?? released.parcelId,
    reason: reason?.trim() || "Hold released",
    ipAddress,
    metadata: { holdId: released.id, leadId: released.leadId },
  });

  return {
    ok: true,
    holdId: released.id,
    assetType: released.assetType as "plot" | "parcel",
    assetId: (released.plotId ?? released.parcelId)!,
    status: "available" as const,
    expiresAt: null,
    serverNow: now.toISOString(),
  };
}

export async function extendHoldService(
  user: AuthUserContext,
  holdId: string,
  hours: number,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Only owners and managers can extend an inventory hold",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  const orgId = user.orgId;
  const cfg = await getOrgHoldSettings(orgId);
  await releaseExpiredHolds(orgId);

  const db = getDb();
  const now = new Date();

  const extended = await db.transaction(async (tx) => {
    const [hold] = await tx
      .select()
      .from(inventoryHolds)
      .where(
        and(
          eq(inventoryHolds.id, holdId),
          eq(inventoryHolds.orgId, orgId),
          isNull(inventoryHolds.releasedAt),
        ),
      )
      .limit(1);

    if (!hold) {
      throw new AuthorizationError("Active hold not found", 404);
    }

    const baseMs = Math.max(hold.expiresAt.getTime(), now.getTime());
    const nextExpiresAt = new Date(baseMs + hours * 3_600_000);
    const maxAllowedMs = hold.createdAt.getTime() + cfg.maxHoldHours * 3_600_000;
    if (nextExpiresAt.getTime() > maxAllowedMs) {
      throw new AuthorizationError(
        `Total hold duration cannot exceed ${cfg.maxHoldHours / 24} days (${cfg.maxHoldHours}h) from creation`,
        400,
      );
    }

    await tx
      .update(inventoryHolds)
      .set({ expiresAt: nextExpiresAt })
      .where(eq(inventoryHolds.id, hold.id));

    if (hold.assetType === "plot" && hold.plotId) {
      await tx
        .update(plots)
        .set({ holdExpiresAt: nextExpiresAt, updatedAt: now })
        .where(eq(plots.id, hold.plotId));
    } else if (hold.assetType === "parcel" && hold.parcelId) {
      await tx
        .update(parcels)
        .set({ holdExpiresAt: nextExpiresAt, updatedAt: now })
        .where(eq(parcels.id, hold.parcelId));
    }

    await tx.insert(leadEvents).values({
      orgId,
      leadId: hold.leadId,
      actorId: user.id,
      eventType: "hold_extended",
      summary: `Extended ${hold.assetType} hold by ${hours}h`,
      metadata: {
        holdId: hold.id,
        nextExpiresAt: nextExpiresAt.toISOString(),
      },
    });

    return { hold, nextExpiresAt };
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "hold_extended",
    targetType: extended.hold.assetType,
    targetId: extended.hold.plotId ?? extended.hold.parcelId,
    reason: `Extended hold by ${hours}h`,
    ipAddress,
    metadata: {
      holdId: extended.hold.id,
      nextExpiresAt: extended.nextExpiresAt.toISOString(),
    },
  });

  return {
    ok: true,
    holdId: extended.hold.id,
    assetType: extended.hold.assetType as "plot" | "parcel",
    assetId: (extended.hold.plotId ?? extended.hold.parcelId)!,
    status: "hold" as const,
    expiresAt: extended.nextExpiresAt.toISOString(),
    serverNow: now.toISOString(),
  };
}
