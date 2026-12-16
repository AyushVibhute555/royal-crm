import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import { plots, projects } from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import { releaseExpiredHolds } from "./holds.service.js";
import {
  findAllProjectsWithCounts,
  findPlotDetailById,
  findProjectFacings,
  findProjectLayout,
  findProjectParcels,
  findProjectPlots,
  findProjectSummaryById,
} from "./repository.js";
import type {
  projectBoardQuerySchema,
  updatePlotPriceBodySchema,
  updateReraBodySchema,
} from "./schemas.js";
import { computePlotTotalInr } from "./units-money.js";

function serializeHoldFieldsForRole(
  user: AuthUserContext,
  row: {
    status: string;
    holdId: string | null;
    holdLeadId: string | null;
    holdLeadName: string | null;
    holdLeadOwnerId: string | null;
    heldByUserId: string | null;
    heldByName: string | null;
    holdExpiresAt: Date | null;
  },
) {
  if (row.status !== "hold") {
    return {
      holdId: null,
      holdLeadId: null,
      holdLeadName: null,
      heldByUserId: null,
      heldByName: null,
      holdDisplayLabel: null,
      holdExpiresAt: null,
      canReleaseHold: false,
      canExtendHold: false,
    };
  }

  const isPrivileged = user.role === "owner_admin" || user.role === "manager";
  const isOwnLeadOrHolder =
    isPrivileged ||
    row.holdLeadOwnerId === user.id ||
    row.heldByUserId === user.id;

  if (!isOwnLeadOrHolder) {
    // Strictly mask other agents' lead/holder identity from non-owning Agent
    return {
      holdId: null,
      holdLeadId: null,
      holdLeadName: null,
      heldByUserId: null,
      heldByName: null,
      holdDisplayLabel: "Held",
      holdExpiresAt: null,
      canReleaseHold: false,
      canExtendHold: false,
    };
  }

  return {
    holdId: row.holdId,
    holdLeadId: row.holdLeadId,
    holdLeadName: row.holdLeadName,
    heldByUserId: row.heldByUserId,
    heldByName: row.heldByName,
    holdDisplayLabel: row.holdLeadName
      ? `Held for ${row.holdLeadName}`
      : "Held",
    holdExpiresAt: row.holdExpiresAt ? row.holdExpiresAt.toISOString() : null,
    canReleaseHold: isPrivileged || row.heldByUserId === user.id,
    canExtendHold: isPrivileged,
  };
}

export async function listProjectsService(user: AuthUserContext) {
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  await releaseExpiredHolds(user.orgId);
  const items = await findAllProjectsWithCounts(user.orgId);
  return {
    role: user.role,
    serverNow: new Date().toISOString(),
    items: items.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      city: p.city,
      locality: p.locality,
      projectType: p.projectType,
      reraStatus: p.reraStatus,
      reraNumber: p.reraNumber,
      reraDeclaration: p.reraDeclaration,
      description: p.description,
      startingPriceInr: p.startingPriceInr,
      counts: p.counts,
    })),
  };
}

export async function getProjectDetailService(
  user: AuthUserContext,
  projectId: string,
  query: z.infer<typeof projectBoardQuerySchema>,
) {
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  await releaseExpiredHolds(user.orgId);
  const project = await findProjectSummaryById(projectId, user.orgId);
  if (!project) {
    throw new AuthorizationError("Project not found", 404);
  }

  const serverNow = new Date().toISOString();

  // Marketing role receives read-only summary counts & starting price only (zero plots/holds/leads)
  if (user.role === "marketing") {
    return {
      role: user.role,
      serverNow,
      restrictedForRole: true,
      project: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        city: project.city,
        locality: project.locality,
        projectType: project.projectType,
        reraStatus: project.reraStatus,
        reraNumber: project.reraNumber,
        reraDeclaration: project.reraDeclaration,
        description: project.description,
        startingPriceInr: project.startingPriceInr,
        counts: project.counts,
      },
      layout: null,
      facings: [],
      plots: [],
      parcels: [],
    };
  }

  const [layout, facings, plotRows, parcelRows] = await Promise.all([
    findProjectLayout(project.id, user.orgId),
    findProjectFacings(project.id, user.orgId),
    findProjectPlots(project.id, user.orgId, query),
    findProjectParcels(project.id, user.orgId, query),
  ]);

  return {
    role: user.role,
    serverNow,
    restrictedForRole: false,
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      city: project.city,
      locality: project.locality,
      projectType: project.projectType,
      reraStatus: project.reraStatus,
      reraNumber: project.reraNumber,
      reraDeclaration: project.reraDeclaration,
      description: project.description,
      startingPriceInr: project.startingPriceInr,
      counts: project.counts,
    },
    layout,
    facings,
    plots: plotRows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      plotNumber: row.plotNumber,
      areaSqft: row.areaSqft,
      facing: row.facing,
      pricePerSqft: row.pricePerSqft,
      totalPriceInr: row.totalPriceInr,
      status: row.status,
      boardRow: row.boardRow,
      boardCol: row.boardCol,
      dimensionsLabel: row.dimensionsLabel,
      isCorner: row.isCorner,
      ...serializeHoldFieldsForRole(user, row),
    })),
    parcels: parcelRows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      parcelCode: row.parcelCode,
      surveyNumber: row.surveyNumber,
      areaSqft: row.areaSqft,
      displayUnit: row.displayUnit,
      pricePerSqft: row.pricePerSqft,
      totalPriceInr: row.totalPriceInr,
      status: row.status,
      waterSource: row.waterSource,
      roadAccess: row.roadAccess,
      ...serializeHoldFieldsForRole(user, row),
    })),
  };
}

export async function getPlotDetailService(
  user: AuthUserContext,
  plotId: string,
) {
  if (user.role === "marketing" || !user.orgId) {
    throw new AuthorizationError(
      "Marketing role cannot access plot or hold details",
      403,
    );
  }
  await releaseExpiredHolds(user.orgId);
  const row = await findPlotDetailById(plotId, user.orgId);
  if (!row) {
    throw new AuthorizationError("Plot not found", 404);
  }

  return {
    role: user.role,
    serverNow: new Date().toISOString(),
    project: {
      id: row.projectId,
      name: row.projectName,
      reraStatus: row.reraStatus,
      reraNumber: row.reraNumber,
      reraDeclaration: row.reraDeclaration,
    },
    plot: {
      id: row.id,
      projectId: row.projectId,
      plotNumber: row.plotNumber,
      areaSqft: row.areaSqft,
      facing: row.facing,
      pricePerSqft: row.pricePerSqft,
      totalPriceInr: row.totalPriceInr,
      status: row.status,
      boardRow: row.boardRow,
      boardCol: row.boardCol,
      dimensionsLabel: row.dimensionsLabel,
      isCorner: row.isCorner,
      ...serializeHoldFieldsForRole(user, row),
    },
  };
}

export async function updateProjectReraService(
  user: AuthUserContext,
  projectId: string,
  body: z.infer<typeof updateReraBodySchema>,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      "Only Owner / Admin may update RERA status",
      403,
    );
  }
  const db = getDb();
  const [existing] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.orgId, user.orgId)))
    .limit(1);

  if (!existing) {
    throw new AuthorizationError("Project not found", 404);
  }

  const nextNumber =
    body.reraStatus === "registered" ? body.reraNumber?.trim() ?? null : null;
  const nextDecl =
    body.reraStatus === "not_applicable"
      ? body.reraDeclaration?.trim() ?? "Not applicable (as declared by company)"
      : null;

  await db
    .update(projects)
    .set({
      reraStatus: body.reraStatus,
      reraNumber: nextNumber,
      reraDeclaration: nextDecl,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId));

  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "project_rera_updated",
    targetType: "project",
    targetId: projectId,
    ipAddress,
    metadata: {
      oldReraStatus: existing.reraStatus,
      newReraStatus: body.reraStatus,
      oldReraNumber: existing.reraNumber,
      newReraNumber: nextNumber,
      oldReraDeclaration: existing.reraDeclaration,
      newReraDeclaration: nextDecl,
    },
  });

  return findProjectSummaryById(projectId, user.orgId);
}

export async function updatePlotPriceService(
  user: AuthUserContext,
  plotId: string,
  body: z.infer<typeof updatePlotPriceBodySchema>,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      "Only Owner / Admin may edit plot pricing",
      403,
    );
  }
  const orgId = user.orgId;
  const db = getDb();

  const updated = await db.transaction(async (tx) => {
    const lock = await tx.execute<{
      id: string;
      project_id: string;
      area_sqft: number;
      price_per_sqft: number | string;
      total_price_inr: number | string;
      status: string;
    }>(
      sql`SELECT id, project_id, area_sqft, price_per_sqft, total_price_inr, status FROM plots WHERE id = ${plotId} AND org_id = ${orgId} FOR UPDATE`,
    );
    const existing = lock.rows[0];
    if (!existing) {
      throw new AuthorizationError("Plot not found", 404);
    }
    if (existing.status === "booked" || existing.status === "sold") {
      throw new AuthorizationError(
        `Price cannot be edited for a ${existing.status} plot`,
        409,
      );
    }

    const oldPricePerSqft = Number(existing.price_per_sqft);
    const oldTotalPriceInr = Number(existing.total_price_inr);
    const nextTotal = computePlotTotalInr(existing.area_sqft, body.pricePerSqft);

    await tx
      .update(plots)
      .set({
        pricePerSqft: body.pricePerSqft,
        totalPriceInr: nextTotal,
        updatedAt: new Date(),
      })
      .where(eq(plots.id, plotId));

    const [minRow] = await tx
      .select({
        minTotal: sql<number>`min(${plots.totalPriceInr})::bigint`,
      })
      .from(plots)
      .where(
        and(eq(plots.projectId, existing.project_id), eq(plots.orgId, orgId)),
      );

    if (minRow?.minTotal) {
      await tx
        .update(projects)
        .set({
          startingPriceInr: Number(minRow.minTotal),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, existing.project_id));
    }

    return {
      oldPricePerSqft,
      newPricePerSqft: body.pricePerSqft,
      oldTotalPriceInr,
      newTotalPriceInr: nextTotal,
    };
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "inventory_price_updated",
    targetType: "plot",
    targetId: plotId,
    ipAddress,
    metadata: updated,
  });

  return getPlotDetailService(user, plotId);
}
