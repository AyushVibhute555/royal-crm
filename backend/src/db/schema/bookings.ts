import {
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth.js";
import { leads } from "./crm.js";
import { paymentStatusEnum } from "./enums.js";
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
    plotId: uuid("plot_id").references(() => plots.id, { onDelete: "set null" }),
    parcelId: uuid("parcel_id").references(() => parcels.id, {
      onDelete: "set null",
    }),
    bookedById: text("booked_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    bookingNumber: text("booking_number").notNull(),
    agreedPriceInr: numeric("agreed_price_inr", { precision: 14, scale: 0 }).notNull(),
    tokenAmountInr: numeric("token_amount_inr", { precision: 14, scale: 0 }).notNull(),
    status: text("status").notNull().default("confirmed"),
    bookedAt: timestamp("booked_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("bookings_org_id_idx").on(table.orgId),
    index("bookings_lead_id_idx").on(table.leadId),
    index("bookings_project_id_idx").on(table.projectId),
    index("bookings_plot_id_idx").on(table.plotId),
    index("bookings_parcel_id_idx").on(table.parcelId),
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
      .references(() => bookings.id, { onDelete: "cascade" }),
    milestoneName: text("milestone_name").notNull(),
    dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
    amountInr: numeric("amount_inr", { precision: 14, scale: 0 }).notNull(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    referenceNo: text("reference_no"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("payments_org_id_idx").on(table.orgId),
    index("payments_booking_id_idx").on(table.bookingId),
    index("payments_status_idx").on(table.status),
  ],
);
