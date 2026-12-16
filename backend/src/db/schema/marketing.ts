import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./auth.js";
import {
  campaignChannelEnum,
  landingTemplateEnum,
  languageEnum,
} from "./enums.js";
import { projects } from "./inventory.js";

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    utmKey: text("utm_key").notNull(),
    channel: campaignChannelEnum("channel").notNull(),
    objective: text("objective").notNull(),
    budgetInr: bigint("budget_inr", { mode: "number" }).notNull(),
    targetLocalities: text("target_localities").array().notNull().default([]),
    status: text("status").notNull().default("active"),
    externalCampaignId: text("external_campaign_id"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("campaigns_org_id_idx").on(table.orgId),
    index("campaigns_project_id_idx").on(table.projectId),
    index("campaigns_channel_idx").on(table.channel),
    uniqueIndex("campaigns_org_utm_key_uidx").on(table.orgId, table.utmKey),
  ],
);

export const creatives = pgTable(
  "creatives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    format: text("format").notNull().default("image"),
    headline: text("headline").notNull(),
    language: languageEnum("language").notNull().default("en"),
    externalAdId: text("external_ad_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("creatives_org_id_idx").on(table.orgId),
    index("creatives_campaign_id_idx").on(table.campaignId),
  ],
);

export const adSpendDaily = pgTable(
  "ad_spend_daily",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    creativeId: uuid("creative_id").references(() => creatives.id, {
      onDelete: "set null",
    }),
    spendDate: date("spend_date").notNull(),
    spendPaise: bigint("spend_paise", { mode: "number" }).notNull(),
    source: text("source").notNull().default("seed"),
    noteLabel: text("note_label"),
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    reportedLeads: integer("reported_leads").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ad_spend_daily_org_id_idx").on(table.orgId),
    index("ad_spend_daily_campaign_id_idx").on(table.campaignId),
    index("ad_spend_daily_creative_id_idx").on(table.creativeId),
    index("ad_spend_daily_date_idx").on(table.spendDate),
    uniqueIndex("ad_spend_daily_org_camp_creative_date_uidx").on(
      table.orgId,
      table.campaignId,
      sql`COALESCE(${table.creativeId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      table.spendDate,
    ),
  ],
);

export const landingPages = pgTable(
  "landing_pages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    publishedTitle: text("published_title"),
    template: landingTemplateEnum("template").notNull().default("plotted_layout"),
    language: languageEnum("language").notNull().default("en"),
    contentJson: jsonb("content_json").notNull(),
    publishedContentJson: jsonb("published_content_json"),
    viewsCount: integer("views_count").notNull().default(0),
    submissionsCount: integer("submissions_count").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    unpublishedAt: timestamp("unpublished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("landing_pages_org_id_idx").on(table.orgId),
    index("landing_pages_campaign_id_idx").on(table.campaignId),
    index("landing_pages_project_id_idx").on(table.projectId),
    uniqueIndex("landing_pages_org_slug_uidx").on(table.orgId, table.slug),
  ],
);

export const publicSubmissionRateLimits = pgTable(
  "public_submission_rate_limits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phoneHmac: text("phone_hmac").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("public_sub_rate_phone_time_idx").on(table.phoneHmac, table.submittedAt),
  ],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    landingPageId: uuid("landing_page_id").references(() => landingPages.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    venue: text("venue").notNull(),
    city: text("city").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    capacity: integer("capacity").notNull().default(100),
    budgetInr: numeric("budget_inr", { precision: 14, scale: 0 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("events_org_id_idx").on(table.orgId),
    index("events_project_id_idx").on(table.projectId),
    index("events_campaign_id_idx").on(table.campaignId),
    index("events_starts_at_idx").on(table.startsAt),
  ],
);
