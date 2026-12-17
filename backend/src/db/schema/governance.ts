import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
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
  integrationEventStatusEnum,
  integrationModeEnum,
  languageEnum,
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
    eventId: text("event_id"),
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
    uniqueIndex("capi_events_lead_event_name_uidx")
      .on(table.leadId, table.eventName)
      .where(sql`${table.leadId} IS NOT NULL`),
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

export const dataRequests = pgTable(
  "data_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    requestType: text("request_type").notNull(),
    status: text("status").notNull().default("requested"),
    subjectName: text("subject_name").notNull(),
    subjectReference: text("subject_reference").notNull(),
    reason: text("reason").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    approvedById: text("approved_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    executedById: text("executed_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("data_requests_org_status_idx").on(table.orgId, table.status),
    index("data_requests_lead_idx").on(table.leadId),
    index("data_requests_contact_idx").on(table.contactId),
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

export const integrationEvents = pgTable(
  "integration_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    provider: text("provider").notNull(),
    eventKey: text("event_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: integrationEventStatusEnum("status").notNull().default("received"),
    error: text("error"),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    replayCount: integer("replay_count").notNull().default(0),
  },
  (table) => [
    uniqueIndex("integration_events_provider_event_key_uidx").on(
      table.provider,
      table.eventKey,
    ),
    index("integration_events_provider_status_received_idx").on(
      table.provider,
      table.status,
      table.receivedAt,
    ),
  ],
);

export const simulatedMetaLeads = pgTable(
  "simulated_meta_leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadgenId: text("leadgen_id").notNull(),
    formId: text("form_id").notNull(),
    formName: text("form_name").notNull(),
    pageId: text("page_id").notNull(),
    campaignExtId: text("campaign_ext_id"),
    adsetExtId: text("adset_ext_id"),
    adExtId: text("ad_ext_id"),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    city: text("city"),
    locality: text("locality"),
    budgetText: text("budget_text"),
    preferredLanguage: languageEnum("preferred_language").notNull().default("en"),
    fieldData: jsonb("field_data").$type<Record<string, unknown>>().notNull(),
    createdTime: timestamp("created_time", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("simulated_meta_leads_leadgen_id_uidx").on(table.leadgenId),
    index("simulated_meta_leads_org_id_idx").on(table.orgId),
  ],
);
