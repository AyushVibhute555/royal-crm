import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth.js";
import { leads } from "./crm.js";
import {
  bookingStatusEnum,
  documentTypeEnum,
  paymentEntryTypeEnum,
  paymentModeEnum,
} from "./enums.js";
import { parcels, plots, projects } from "./inventory.js";

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "restrict" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    assetType: text("asset_type").notNull().default("plot"),
    plotId: uuid("plot_id").references(() => plots.id, { onDelete: "set null" }),
    parcelId: uuid("parcel_id").references(() => parcels.id, {
      onDelete: "set null",
    }),
    bookedById: text("booked_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    bookingNumber: text("booking_number").notNull(),
    companyNameSnapshot: text("company_name_snapshot"),
    reraLineSnapshot: text("rera_line_snapshot"),
    termsVersionSnapshot: text("terms_version_snapshot"),
    termsHashSnapshot: text("terms_hash_snapshot"),
    termsNoticeSnapshot: text("terms_notice_snapshot"),
    termsClausesSnapshot: jsonb("terms_clauses_snapshot").$type<string[]>(),
    basePriceInr: bigint("base_price_inr", { mode: "number" }).notNull(),
    discountInr: bigint("discount_inr", { mode: "number" }).notNull().default(0),
    discountReason: text("discount_reason"),
    agreedPriceInr: bigint("agreed_price_inr", { mode: "number" }).notNull(),
    tokenAmountInr: bigint("token_amount_inr", { mode: "number" }).notNull(),
    scheduleTemplate: text("schedule_template").notNull().default("phased"),
    status: bookingStatusEnum("status").notNull().default("confirmed"),
    bookedAt: timestamp("booked_at", { withTimezone: true }).defaultNow().notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledById: text("cancelled_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelReason: text("cancel_reason"),
    idempotencyKey: text("idempotency_key"),
    idempotencyHash: text("idempotency_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "bookings_single_asset_chk",
      sql`(${table.assetType} = 'plot' AND ${table.plotId} IS NOT NULL AND ${table.parcelId} IS NULL) OR (${table.assetType} = 'parcel' AND ${table.parcelId} IS NOT NULL AND ${table.plotId} IS NULL)`,
    ),
    index("bookings_org_id_idx").on(table.orgId),
    index("bookings_lead_id_idx").on(table.leadId),
    index("bookings_project_id_idx").on(table.projectId),
    index("bookings_plot_id_idx").on(table.plotId),
    index("bookings_parcel_id_idx").on(table.parcelId),
    index("bookings_status_idx").on(table.status),
    uniqueIndex("bookings_org_number_uidx").on(table.orgId, table.bookingNumber),
    uniqueIndex("bookings_active_plot_uidx")
      .on(table.plotId)
      .where(sql`${table.status} = 'confirmed' AND ${table.plotId} IS NOT NULL`),
    uniqueIndex("bookings_active_parcel_uidx")
      .on(table.parcelId)
      .where(sql`${table.status} = 'confirmed' AND ${table.parcelId} IS NOT NULL`),
    uniqueIndex("bookings_idempotency_uidx")
      .on(table.orgId, table.bookedById, table.idempotencyKey)
      .where(
        sql`${table.idempotencyKey} IS NOT NULL AND ${table.bookedById} IS NOT NULL`,
      ),
  ],
);

export const bookingSequences = pgTable(
  "booking_sequences",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (table) => [
    primaryKey({
      name: "booking_sequences_pk",
      columns: [table.orgId, table.fiscalYear],
    }),
  ],
);

export const bookingInstallments = pgTable(
  "booking_installments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    milestoneName: text("milestone_name").notNull(),
    dueDate: date("due_date").notNull(),
    amountInr: bigint("amount_inr", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "booking_installments_positive_chk",
      sql`${table.amountInr} > 0`,
    ),
    index("booking_installments_org_id_idx").on(table.orgId),
    index("booking_installments_booking_id_idx").on(table.bookingId),
    index("booking_installments_due_date_idx").on(table.dueDate),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    installmentId: uuid("installment_id").references(
      () => bookingInstallments.id,
      { onDelete: "set null" },
    ),
    entryType: paymentEntryTypeEnum("entry_type").notNull().default("payment"),
    reversesPaymentId: uuid("reverses_payment_id").references(
      (): AnyPgColumn => payments.id,
      { onDelete: "restrict" },
    ),
    amountInr: bigint("amount_inr", { mode: "number" }).notNull(),
    paymentMode: paymentModeEnum("payment_mode").notNull(),
    referenceNo: text("reference_no").notNull(),
    reason: text("reason"),
    paidAt: timestamp("paid_at", { withTimezone: true }).defaultNow().notNull(),
    recordedById: text("recorded_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "payments_entry_amount_chk",
      sql`(${table.entryType} = 'payment' AND ${table.amountInr} > 0 AND ${table.reversesPaymentId} IS NULL) OR (${table.entryType} = 'reversal' AND ${table.amountInr} < 0 AND ${table.reversesPaymentId} IS NOT NULL)`,
    ),
    index("payments_org_id_idx").on(table.orgId),
    index("payments_booking_id_idx").on(table.bookingId),
    index("payments_paid_at_idx").on(table.paidAt),
    uniqueIndex("payments_reverses_payment_uidx")
      .on(table.reversesPaymentId)
      .where(sql`${table.reversesPaymentId} IS NOT NULL`),
  ],
);

export const documentSequences = pgTable(
  "document_sequences",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (table) => [
    primaryKey({
      name: "document_sequences_pk",
      columns: [table.orgId, table.fiscalYear],
    }),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentNumber: text("document_number").notNull(),
    documentType: documentTypeEnum("document_type").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    bookingId: uuid("booking_id").references(() => bookings.id, {
      onDelete: "set null",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    plotId: uuid("plot_id").references(() => plots.id, {
      onDelete: "set null",
    }),
    parcelId: uuid("parcel_id").references(() => parcels.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    isSample: boolean("is_sample").notNull().default(false),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    generatedById: text("generated_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    generatedAt: timestamp("generated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("documents_org_id_idx").on(table.orgId),
    index("documents_lead_id_idx").on(table.leadId),
    index("documents_booking_id_idx").on(table.bookingId),
    index("documents_project_id_idx").on(table.projectId),
    uniqueIndex("documents_org_number_uidx").on(
      table.orgId,
      table.documentNumber,
    ),
  ],
);
