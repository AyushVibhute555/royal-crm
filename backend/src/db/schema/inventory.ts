import {
  boolean,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  jsonb,
} from "drizzle-orm/pg-core";
import { organizations } from "./auth.js";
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
    startingPriceInr: numeric("starting_price_inr", { precision: 14, scale: 0 }),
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
    pricePerSqft: integer("price_per_sqft").notNull(),
    totalPriceInr: numeric("total_price_inr", { precision: 14, scale: 0 }).notNull(),
    status: inventoryStatusEnum("status").notNull().default("available"),
    holdLeadId: uuid("hold_lead_id"),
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
    pricePerSqft: integer("price_per_sqft").notNull(),
    totalPriceInr: numeric("total_price_inr", { precision: 14, scale: 0 }).notNull(),
    status: inventoryStatusEnum("status").notNull().default("available"),
    holdLeadId: uuid("hold_lead_id"),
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
