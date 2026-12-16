import { and, asc, eq, gte, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  inventoryHolds,
  layouts,
  leads,
  parcels,
  plots,
  projects,
  users,
} from "../../db/schema/index.js";

export interface PlotBoardFilters {
  status?: "available" | "hold" | "booked" | "sold";
  facing?: string;
  minSqft?: number;
  maxSqft?: number;
  minPriceInr?: number;
  maxPriceInr?: number;
  q?: string;
}

export async function findAllProjectsWithCounts(orgId: string) {
  const db = getDb();
  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.orgId, orgId))
    .orderBy(asc(projects.name));

  const plotStats = await db
    .select({
      projectId: plots.projectId,
      status: plots.status,
      cnt: sql<number>`count(*)::int`,
    })
    .from(plots)
    .where(eq(plots.orgId, orgId))
    .groupBy(plots.projectId, plots.status);

  const parcelStats = await db
    .select({
      projectId: parcels.projectId,
      status: parcels.status,
      cnt: sql<number>`count(*)::int`,
    })
    .from(parcels)
    .where(eq(parcels.orgId, orgId))
    .groupBy(parcels.projectId, parcels.status);

  const statsMap = new Map<
    string,
    { available: number; hold: number; booked: number; sold: number }
  >();
  for (const row of [...plotStats, ...parcelStats]) {
    const entry = statsMap.get(row.projectId) ?? {
      available: 0,
      hold: 0,
      booked: 0,
      sold: 0,
    };
    entry[row.status] += Number(row.cnt);
    statsMap.set(row.projectId, entry);
  }

  return projectRows.map((proj) => {
    const counts = statsMap.get(proj.id) ?? {
      available: 0,
      hold: 0,
      booked: 0,
      sold: 0,
    };
    const total =
      counts.available + counts.hold + counts.booked + counts.sold;
    const salesProgressPct =
      total > 0
        ? Math.round(((counts.booked + counts.sold) / total) * 100)
        : 0;
    return {
      ...proj,
      counts: {
        ...counts,
        total,
        salesProgressPct,
      },
    };
  });
}

export async function findProjectSummaryById(projectId: string, orgId: string) {
  const all = await findAllProjectsWithCounts(orgId);
  return all.find((p) => p.id === projectId) ?? null;
}

export async function findProjectLayout(projectId: string, orgId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      id: layouts.id,
      name: layouts.name,
      gridCols: layouts.gridCols,
      gridRows: layouts.gridRows,
    })
    .from(layouts)
    .where(and(eq(layouts.projectId, projectId), eq(layouts.orgId, orgId)))
    .limit(1);
  return row ?? null;
}

export async function findProjectPlots(
  projectId: string,
  orgId: string,
  filters: PlotBoardFilters,
) {
  const db = getDb();
  const cond: SQL[] = [
    eq(plots.orgId, orgId),
    eq(plots.projectId, projectId),
  ];
  if (filters.status) cond.push(eq(plots.status, filters.status));
  if (filters.facing) {
    cond.push(sql`lower(${plots.facing}) = ${filters.facing.toLowerCase()}`);
  }
  if (filters.minSqft !== undefined) cond.push(gte(plots.areaSqft, filters.minSqft));
  if (filters.maxSqft !== undefined) cond.push(lte(plots.areaSqft, filters.maxSqft));
  if (filters.minPriceInr !== undefined) {
    cond.push(gte(plots.totalPriceInr, Math.round(filters.minPriceInr)));
  }
  if (filters.maxPriceInr !== undefined) {
    cond.push(lte(plots.totalPriceInr, Math.round(filters.maxPriceInr)));
  }
  if (filters.q && filters.q.trim()) {
    const pattern = `%${filters.q.trim()}%`;
    cond.push(
      or(
        sql`${plots.plotNumber} ILIKE ${pattern}`,
        sql`${plots.facing} ILIKE ${pattern}`,
      )!,
    );
  }

  return db
    .select({
      id: plots.id,
      projectId: plots.projectId,
      plotNumber: plots.plotNumber,
      areaSqft: plots.areaSqft,
      facing: plots.facing,
      pricePerSqft: plots.pricePerSqft,
      totalPriceInr: plots.totalPriceInr,
      status: plots.status,
      boardRow: plots.boardRow,
      boardCol: plots.boardCol,
      dimensionsLabel: plots.dimensionsLabel,
      isCorner: plots.isCorner,
      holdLeadId: plots.holdLeadId,
      heldByUserId: plots.heldByUserId,
      holdExpiresAt: plots.holdExpiresAt,
      holdId: inventoryHolds.id,
      holdLeadName: leads.fullName,
      holdLeadOwnerId: leads.ownerId,
      heldByName: users.name,
    })
    .from(plots)
    .leftJoin(
      inventoryHolds,
      and(eq(inventoryHolds.plotId, plots.id), isNull(inventoryHolds.releasedAt)),
    )
    .leftJoin(leads, eq(plots.holdLeadId, leads.id))
    .leftJoin(users, eq(plots.heldByUserId, users.id))
    .where(and(...cond))
    .orderBy(asc(plots.boardRow), asc(plots.boardCol), asc(plots.plotNumber));
}

export async function findProjectFacings(projectId: string, orgId: string) {
  const db = getDb();
  const rows = await db
    .selectDistinct({ facing: plots.facing })
    .from(plots)
    .where(and(eq(plots.projectId, projectId), eq(plots.orgId, orgId)))
    .orderBy(asc(plots.facing));
  return rows.map((r) => r.facing);
}

export async function findProjectParcels(
  projectId: string,
  orgId: string,
  filters: PlotBoardFilters,
) {
  const db = getDb();
  const cond: SQL[] = [
    eq(parcels.orgId, orgId),
    eq(parcels.projectId, projectId),
  ];
  if (filters.status) cond.push(eq(parcels.status, filters.status));
  if (filters.minSqft !== undefined) cond.push(gte(parcels.areaSqft, filters.minSqft));
  if (filters.maxSqft !== undefined) cond.push(lte(parcels.areaSqft, filters.maxSqft));
  if (filters.minPriceInr !== undefined) {
    cond.push(gte(parcels.totalPriceInr, Math.round(filters.minPriceInr)));
  }
  if (filters.maxPriceInr !== undefined) {
    cond.push(lte(parcels.totalPriceInr, Math.round(filters.maxPriceInr)));
  }

  return db
    .select({
      id: parcels.id,
      projectId: parcels.projectId,
      parcelCode: parcels.parcelCode,
      surveyNumber: parcels.surveyNumber,
      areaSqft: parcels.areaSqft,
      displayUnit: parcels.displayUnit,
      pricePerSqft: parcels.pricePerSqft,
      totalPriceInr: parcels.totalPriceInr,
      status: parcels.status,
      waterSource: parcels.waterSource,
      roadAccess: parcels.roadAccess,
      holdLeadId: parcels.holdLeadId,
      heldByUserId: parcels.heldByUserId,
      holdExpiresAt: parcels.holdExpiresAt,
      holdId: inventoryHolds.id,
      holdLeadName: leads.fullName,
      holdLeadOwnerId: leads.ownerId,
      heldByName: users.name,
    })
    .from(parcels)
    .leftJoin(
      inventoryHolds,
      and(
        eq(inventoryHolds.parcelId, parcels.id),
        isNull(inventoryHolds.releasedAt),
      ),
    )
    .leftJoin(leads, eq(parcels.holdLeadId, leads.id))
    .leftJoin(users, eq(parcels.heldByUserId, users.id))
    .where(and(...cond))
    .orderBy(asc(parcels.parcelCode));
}

export async function findPlotDetailById(plotId: string, orgId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      id: plots.id,
      projectId: plots.projectId,
      plotNumber: plots.plotNumber,
      areaSqft: plots.areaSqft,
      facing: plots.facing,
      pricePerSqft: plots.pricePerSqft,
      totalPriceInr: plots.totalPriceInr,
      status: plots.status,
      boardRow: plots.boardRow,
      boardCol: plots.boardCol,
      dimensionsLabel: plots.dimensionsLabel,
      isCorner: plots.isCorner,
      holdLeadId: plots.holdLeadId,
      heldByUserId: plots.heldByUserId,
      holdExpiresAt: plots.holdExpiresAt,
      holdId: inventoryHolds.id,
      holdLeadName: leads.fullName,
      holdLeadOwnerId: leads.ownerId,
      heldByName: users.name,
      projectName: projects.name,
      reraStatus: projects.reraStatus,
      reraNumber: projects.reraNumber,
      reraDeclaration: projects.reraDeclaration,
    })
    .from(plots)
    .innerJoin(projects, eq(plots.projectId, projects.id))
    .leftJoin(
      inventoryHolds,
      and(eq(inventoryHolds.plotId, plots.id), isNull(inventoryHolds.releasedAt)),
    )
    .leftJoin(leads, eq(plots.holdLeadId, leads.id))
    .leftJoin(users, eq(plots.heldByUserId, users.id))
    .where(and(eq(plots.id, plotId), eq(plots.orgId, orgId)))
    .limit(1);

  return row ?? null;
}
