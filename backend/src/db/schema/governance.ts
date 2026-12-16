import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth.js";
import { contacts, leads } from "./crm.js";
import {
  capiStatusEnum,
  consentPurposeEnum,
  consentStatusEnum,
  integrationModeEnum,
} from "./enums.js";

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    linkUrl: text("link_url"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("notifications_org_id_idx").on(table.orgId),
    index("notifications_user_id_read_idx").on(table.userId, table.isRead),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    reason: text("reason"),
    ipAddress: text("ip_address"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("audit_logs_org_id_idx").on(table.orgId),
    index("audit_logs_actor_user_idx").on(table.actorUserId),
    index("audit_logs_action_idx").on(table.action),
    index("audit_logs_target_idx").on(table.targetType, table.targetId),
    index("audit_logs_created_at_idx").on(table.createdAt),
  ],
);

export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    source: text("source").notNull(),
    channel: text("channel").notNull(),
    purpose: consentPurposeEnum("purpose").notNull(),
    status: consentStatusEnum("status").notNull().default("granted"),
    noticeVersion: text("notice_version").notNull(),
    noticeText: text("notice_text").notNull(),
    noticeHash: text("notice_hash"),
    pageSlug: text("page_slug"),
    consentedAt: timestamp("consented_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    ipAddress: text("ip_address"),
    ipHmac: text("ip_hmac"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("consent_records_org_id_idx").on(table.orgId),
    index("consent_records_contact_id_idx").on(table.contactId),
    index("consent_records_lead_id_idx").on(table.leadId),
  ],
);

export const capiEvents = pgTable(
  "capi_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    eventName: text("event_name").notNull(),
    stage: text("stage").notNull(),
    payload: jsonb("payload").notNull(),
    mode: integrationModeEnum("mode").notNull().default("simulated"),
    status: capiStatusEnum("status").notNull().default("simulated"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("capi_events_org_id_idx").on(table.orgId),
    index("capi_events_lead_id_idx").on(table.leadId),
    index("capi_events_created_at_idx").on(table.createdAt),
  ],
);

export const settings = pgTable(
  "settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    updatedById: text("updated_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("settings_org_id_idx").on(table.orgId),
    uniqueIndex("settings_org_key_uidx").on(table.orgId, table.key),
  ],
);

export const integrationStatus = pgTable(
  "integration_status",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    displayName: text("display_name").notNull(),
    mode: integrationModeEnum("mode").notNull().default("simulated"),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }),
    lastError: text("last_error"),
    configSummary: jsonb("config_summary"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("integration_status_org_id_idx").on(table.orgId),
    uniqueIndex("integration_status_org_provider_uidx").on(
      table.orgId,
      table.provider,
    ),
  ],
);

export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull().default("leads"),
    name: text("name").notNull(),
    filtersJson: jsonb("filters_json").$type<Record<string, unknown>>().notNull(),
    columnsJson: jsonb("columns_json").$type<string[]>().notNull(),
    sortJson: jsonb("sort_json")
      .$type<{ sortBy: string; sortDir: "asc" | "desc" }>()
      .notNull(),
    isShared: boolean("is_shared").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("saved_views_org_id_idx").on(table.orgId),
    index("saved_views_user_entity_idx").on(table.userId, table.entityType),
  ],
);
