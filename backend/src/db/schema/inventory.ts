import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations, users } from "./auth.js";
import {
  inventoryStatusEnum,
  projectTypeEnum,
  reraStatusEnum,
} from "./enums.js";

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    city: text("city").notNull(),
    locality: text("locality").notNull(),
    projectType: projectTypeEnum("project_type").notNull(),
    reraStatus: reraStatusEnum("rera_status").notNull(),
    reraNumber: text("rera_number"),
    reraDeclaration: text("rera_declaration"),
    brochureUrl: text("brochure_url"),
    description: text("description"),
    startingPriceInr: bigint("starting_price_inr", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("projects_org_id_idx").on(table.orgId),
    uniqueIndex("projects_org_slug_uidx").on(table.orgId, table.slug),
  ],
);

export const layouts = pgTable(
  "layouts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    totalUnits: integer("total_units").notNull().default(0),
    gridCols: integer("grid_cols").notNull().default(12),
    gridRows: integer("grid_rows").notNull().default(12),
    svgMetadata: jsonb("svg_metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("layouts_org_id_idx").on(table.orgId),
    index("layouts_project_id_idx").on(table.projectId),
  ],
);

export const plots = pgTable(
  "plots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    layoutId: uuid("layout_id").references(() => layouts.id, {
      onDelete: "set null",
    }),
    plotNumber: text("plot_number").notNull(),
    areaSqft: doublePrecision("area_sqft").notNull(),
    facing: text("facing").notNull(),
    pricePerSqft: bigint("price_per_sqft", { mode: "number" }).notNull(),
    totalPriceInr: bigint("total_price_inr", { mode: "number" }).notNull(),
    status: inventoryStatusEnum("status").notNull().default("available"),
    holdLeadId: uuid("hold_lead_id"),
    heldByUserId: text("held_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    boardRow: integer("board_row").notNull().default(0),
    boardCol: integer("board_col").notNull().default(0),
    dimensionsLabel: text("dimensions_label"),
    isCorner: boolean("is_corner").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("plots_org_id_idx").on(table.orgId),
    index("plots_project_id_idx").on(table.projectId),
    index("plots_layout_id_idx").on(table.layoutId),
    index("plots_status_idx").on(table.status),
    index("plots_hold_expires_idx").on(table.holdExpiresAt),
  ],
);

export const parcels = pgTable(
  "parcels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    parcelCode: text("parcel_code").notNull(),
    surveyNumber: text("survey_number").notNull(),
    areaSqft: doublePrecision("area_sqft").notNull(),
    displayUnit: text("display_unit").notNull().default("acre"),
    pricePerSqft: bigint("price_per_sqft", { mode: "number" }).notNull(),
    totalPriceInr: bigint("total_price_inr", { mode: "number" }).notNull(),
    status: inventoryStatusEnum("status").notNull().default("available"),
    holdLeadId: uuid("hold_lead_id"),
    heldByUserId: text("held_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    waterSource: text("water_source"),
    roadAccess: text("road_access"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("parcels_org_id_idx").on(table.orgId),
    index("parcels_project_id_idx").on(table.projectId),
    index("parcels_status_idx").on(table.status),
  ],
);

export const inventoryHolds = pgTable(
  "inventory_holds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    assetType: text("asset_type").notNull(), // "plot" | "parcel"
    plotId: uuid("plot_id").references(() => plots.id, { onDelete: "cascade" }),
    parcelId: uuid("parcel_id").references(() => parcels.id, {
      onDelete: "cascade",
    }),
    leadId: uuid("lead_id").notNull(),
    heldByUserId: text("held_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releaseReason: text("release_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("inventory_holds_org_id_idx").on(table.orgId),
    index("inventory_holds_user_active_idx").on(
      table.heldByUserId,
      table.releasedAt,
    ),
    index("inventory_holds_lead_idx").on(table.leadId),
    check(
      "inventory_holds_single_asset_chk",
      sql`(${table.assetType} = 'plot' AND ${table.plotId} IS NOT NULL AND ${table.parcelId} IS NULL) OR (${table.assetType} = 'parcel' AND ${table.parcelId} IS NOT NULL AND ${table.plotId} IS NULL)`,
    ),
    uniqueIndex("inventory_holds_active_plot_uidx")
      .on(table.plotId)
      .where(sql`${table.releasedAt} IS NULL AND ${table.plotId} IS NOT NULL`),
    uniqueIndex("inventory_holds_active_parcel_uidx")
      .on(table.parcelId)
      .where(sql`${table.releasedAt} IS NULL AND ${table.parcelId} IS NOT NULL`),
  ],
);
