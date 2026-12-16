import { sql } from "drizzle-orm";
import type { Database } from "../client.js";
import { layouts, parcels, plots, projects } from "../schema/index.js";
import { deterministicUuid, type SeedRng } from "./rng.js";

export interface DemoProjectDefinition {
  key: string;
  name: string;
  slug: string;
  city: string;
  locality: string;
  projectType: "plotted_layout" | "farm_land";
  reraStatus: "registered" | "not_applicable";
  reraNumber: string | null;
  reraDeclaration: string | null;
  unitCount: number;
  gridCols: number;
  gridRows: number;
  pricePerSqftRange: [number, number];
  startingPriceInr: number;
  description: string;
}

/**
 * Fictional sample projects for Royal Infra Realty.
 * Rename these definitions to customise the demo for client pitches.
 */
export const DEMO_PROJECT_DEFINITIONS: readonly DemoProjectDefinition[] = [
  {
    key: "royal-greens",
    name: "Royal Greens",
    slug: "royal-greens",
    city: "Bengaluru",
    locality: "Devanahalli",
    projectType: "plotted_layout",
    reraStatus: "registered",
    reraNumber: "PRM/KA/RERA/DEMO/0001",
    reraDeclaration: null,
    unitCount: 142,
    gridCols: 12,
    gridRows: 12,
    pricePerSqftRange: [4200, 4850],
    startingPriceInr: 5040000,
    description:
      "Gated plotted residential community 12 minutes from Kempegowda International Airport with underground utilities and landscaped avenues.",
  },
  {
    key: "royal-heritage-layout",
    name: "Royal Heritage Layout",
    slug: "royal-heritage-layout",
    city: "Mysuru",
    locality: "Hunsur Road",
    projectType: "plotted_layout",
    reraStatus: "registered",
    reraNumber: "PRM/KA/RERA/DEMO/0002",
    reraDeclaration: null,
    unitCount: 220,
    gridCols: 15,
    gridRows: 15,
    pricePerSqftRange: [2850, 3400],
    startingPriceInr: 3420000,
    description:
      "Well-connected MUDA-corridor plotted enclave designed for Mysuru families and long-term capital appreciation.",
  },
  {
    key: "royal-meadows",
    name: "Royal Meadows",
    slug: "royal-meadows",
    city: "Gadag",
    locality: "Hubballi Highway",
    projectType: "plotted_layout",
    reraStatus: "registered",
    reraNumber: "PRM/KA/RERA/DEMO/0003",
    reraDeclaration: null,
    unitCount: 96,
    gridCols: 12,
    gridRows: 8,
    pricePerSqftRange: [1450, 1850],
    startingPriceInr: 1740000,
    description:
      "Clear-title residential plots in Gadag with wide concrete roads, parks, and ready water lines.",
  },
  {
    key: "royal-farms",
    name: "Royal Farms",
    slug: "royal-farms",
    city: "Gundlupet",
    locality: "Bandipur Corridor",
    projectType: "farm_land",
    reraStatus: "not_applicable",
    reraNumber: null,
    reraDeclaration: "Not applicable (as declared by company)",
    unitCount: 24,
    gridCols: 6,
    gridRows: 4,
    pricePerSqftRange: [185, 250],
    startingPriceInr: 8058600,
    description:
      "Managed agricultural and weekend farmhouse parcels (1 to 5 acres) with drip irrigation, fencing, and solar perimeter lighting.",
  },
];

export interface SeededProjectsResult {
  projectsByKey: Map<string, { id: string; def: DemoProjectDefinition }>;
  plotIdsByProject: Map<string, string[]>;
  availablePlotIdsByProject: Map<string, string[]>;
  plotPricesById: Map<string, number>;
  parcelIdsByProject: Map<string, string[]>;
  availableParcelIdsByProject: Map<string, string[]>;
  parcelPricesById: Map<string, number>;
  totalPlots: number;
  totalParcels: number;
}

const PLOT_DIMENSIONS = [
  { sqft: 1200, label: "30×40 ft" },
  { sqft: 1500, label: "30×50 ft" },
  { sqft: 1800, label: "30×60 ft" },
  { sqft: 2400, label: "40×60 ft" },
] as const;

const FACINGS = ["East", "North", "West", "South"] as const;

export async function seedProjects(
  db: Database,
  orgId: string,
  rng: SeedRng,
): Promise<SeededProjectsResult> {
  const projectsByKey = new Map<
    string,
    { id: string; def: DemoProjectDefinition }
  >();
  const plotIdsByProject = new Map<string, string[]>();
  const availablePlotIdsByProject = new Map<string, string[]>();
  const plotPricesById = new Map<string, number>();
  const parcelIdsByProject = new Map<string, string[]>();
  const availableParcelIdsByProject = new Map<string, string[]>();
  const parcelPricesById = new Map<string, number>();
  let totalPlots = 0;
  let totalParcels = 0;

  for (const def of DEMO_PROJECT_DEFINITIONS) {
    const projectId = deterministicUuid(`project:${def.key}`);
    await db
      .insert(projects)
      .values({
        id: projectId,
        orgId,
        name: def.name,
        slug: def.slug,
        city: def.city,
        locality: def.locality,
        projectType: def.projectType,
        reraStatus: def.reraStatus,
        reraNumber: def.reraNumber,
        reraDeclaration: def.reraDeclaration,
        brochureUrl: `/brochures/${def.slug}.pdf`,
        description: def.description,
        startingPriceInr: def.startingPriceInr,
      })
      .onConflictDoUpdate({
        target: projects.id,
        set: {
          name: def.name,
          reraStatus: def.reraStatus,
          reraNumber: def.reraNumber,
          reraDeclaration: def.reraDeclaration,
          startingPriceInr: def.startingPriceInr,
        },
      });
    projectsByKey.set(def.key, { id: projectId, def });

    if (def.projectType === "plotted_layout") {
      const layoutId = deterministicUuid(`layout:${def.key}`);
      await db
        .insert(layouts)
        .values({
          id: layoutId,
          orgId,
          projectId,
          name: `${def.name} Master Plan`,
          totalUnits: def.unitCount,
          gridCols: def.gridCols,
          gridRows: def.gridRows,
          svgMetadata: { roadWidthFt: 40, clubhouseRow: 0 },
        })
        .onConflictDoUpdate({
          target: layouts.id,
          set: {
            totalUnits: def.unitCount,
            gridCols: def.gridCols,
            gridRows: def.gridRows,
          },
        });

      const plotRows: (typeof plots.$inferInsert)[] = [];
      const plotIds: string[] = [];
      const availablePlotIds: string[] = [];

      for (let i = 0; i < def.unitCount; i += 1) {
        const plotId = deterministicUuid(`plot:${def.key}:${i + 1}`);
        const dim = rng.pick(PLOT_DIMENSIONS);
        const facing = rng.pick(FACINGS);
        const baseRate = rng.int(def.pricePerSqftRange[0], def.pricePerSqftRange[1]);
        const isCorner = i % 11 === 0;
        const rate = isCorner ? baseRate + 250 : baseRate;
        const total = Math.round(dim.sqft * rate);
        const roll = rng.next();
        const status: "available" | "sold" = roll < 0.22 ? "sold" : "available";

        plotIds.push(plotId);
        plotPricesById.set(plotId, total);
        if (status === "available") {
          availablePlotIds.push(plotId);
        }
        plotRows.push({
          id: plotId,
          orgId,
          projectId,
          layoutId,
          plotNumber: `${def.slug.slice(6, 8).toUpperCase()}-${String(i + 1).padStart(3, "0")}`,
          areaSqft: dim.sqft,
          facing,
          pricePerSqft: rate,
          totalPriceInr: total,
          status,
          boardRow: Math.floor(i / def.gridCols),
          boardCol: i % def.gridCols,
          dimensionsLabel: dim.label,
          isCorner,
        });
      }

      await db
        .insert(plots)
        .values(plotRows)
        .onConflictDoUpdate({
          target: plots.id,
          set: {
            pricePerSqft: sql`excluded.price_per_sqft`,
            totalPriceInr: sql`excluded.total_price_inr`,
            status: sql`excluded.status`,
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
          },
        });
      totalPlots += plotRows.length;
      plotIdsByProject.set(projectId, plotIds);
      availablePlotIdsByProject.set(projectId, availablePlotIds);
    } else {
      const parcelRows: (typeof parcels.$inferInsert)[] = [];
      const parcelIds: string[] = [];
      const availableParcelIds: string[] = [];

      for (let i = 0; i < def.unitCount; i += 1) {
        const parcelId = deterministicUuid(`parcel:${def.key}:${i + 1}`);
        const acres = rng.weighted([
          { value: 1, weight: 30 },
          { value: 1.5, weight: 25 },
          { value: 2, weight: 20 },
          { value: 3, weight: 15 },
          { value: 5, weight: 10 },
        ]);
        const areaSqft = Math.round(acres * 43_560);
        const rate = rng.int(def.pricePerSqftRange[0], def.pricePerSqftRange[1]);
        const total = Math.round(areaSqft * rate);
        const status: "available" | "sold" = rng.next() < 0.2 ? "sold" : "available";

        parcelIds.push(parcelId);
        parcelPricesById.set(parcelId, total);
        if (status === "available") {
          availableParcelIds.push(parcelId);
        }
        parcelRows.push({
          id: parcelId,
          orgId,
          projectId,
          parcelCode: `RF-${String(i + 1).padStart(2, "0")}`,
          surveyNumber: `SY-${110 + i}/${(i % 4) + 1}`,
          areaSqft,
          displayUnit: "acre",
          pricePerSqft: rate,
          totalPriceInr: total,
          status,
          waterSource: i % 2 === 0 ? "Borewell + Drip Grid" : "Shared Reservoir + Drip",
          roadAccess: "30 ft Tarred Estate Road",
        });
      }

      await db
        .insert(parcels)
        .values(parcelRows)
        .onConflictDoUpdate({
          target: parcels.id,
          set: {
            pricePerSqft: sql`excluded.price_per_sqft`,
            totalPriceInr: sql`excluded.total_price_inr`,
            status: sql`excluded.status`,
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
          },
        });
      totalParcels += parcelRows.length;
      parcelIdsByProject.set(projectId, parcelIds);
      availableParcelIdsByProject.set(projectId, availableParcelIds);
    }
  }

  return {
    projectsByKey,
    plotIdsByProject,
    availablePlotIdsByProject,
    plotPricesById,
    parcelIdsByProject,
    availableParcelIdsByProject,
    parcelPricesById,
    totalPlots,
    totalParcels,
  };
}
