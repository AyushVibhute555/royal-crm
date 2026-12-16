import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth.js";
import {
  buyerTypeEnum,
  campaignChannelEnum,
  languageEnum,
  leadStageEnum,
  leadStatusEnum,
  scoreBandEnum,
  taskStatusEnum,
  visitOutcomeEnum,
} from "./enums.js";
import { projects } from "./inventory.js";
import { campaigns, creatives, events, landingPages } from "./marketing.js";

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    primaryPhoneE164: text("primary_phone_e164"),
    email: text("email"),
    city: text("city"),
    locality: text("locality"),
    preferredLanguage: languageEnum("preferred_language").notNull().default("en"),
    isDemoSeed: boolean("is_demo_seed").notNull().default(false),
    isAnonymized: boolean("is_anonymized").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("contacts_org_id_idx").on(table.orgId),
    index("contacts_phone_idx").on(table.primaryPhoneE164),
    index("contacts_email_idx").on(table.email),
    index("contacts_full_name_trgm_idx").using(
      "gin",
      table.fullName.op("gin_trgm_ops"),
    ),
  ],
);

export const contactIdentities = pgTable(
  "contact_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    phoneE164: text("phone_e164"),
    waId: text("wa_id"),
    bsuid: text("bsuid"),
    igId: text("ig_id"),
    psid: text("psid"),
    metaLeadId: text("meta_lead_id"),
    linkedinLeadId: text("linkedin_lead_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("contact_identities_org_id_idx").on(table.orgId),
    index("contact_identities_contact_id_idx").on(table.contactId),
    index("contact_identities_phone_idx").on(table.phoneE164),
    index("contact_identities_wa_id_idx").on(table.waId),
    index("contact_identities_bsuid_idx").on(table.bsuid),
    index("contact_identities_ig_id_idx").on(table.igId),
    index("contact_identities_psid_idx").on(table.psid),
    index("contact_identities_meta_lead_idx").on(table.metaLeadId),
    index("contact_identities_linkedin_lead_idx").on(table.linkedinLeadId),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    ownerId: text("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    creativeId: uuid("creative_id").references(() => creatives.id, {
      onDelete: "set null",
    }),
    landingPageId: uuid("landing_page_id").references(() => landingPages.id, {
      onDelete: "set null",
    }),
    fullName: text("full_name").notNull(),
    budgetMinInr: numeric("budget_min_inr", { precision: 14, scale: 0 }),
    budgetMaxInr: numeric("budget_max_inr", { precision: 14, scale: 0 }),
    preferredLanguage: languageEnum("preferred_language").notNull().default("en"),
    locality: text("locality"),
    buyerType: buyerTypeEnum("buyer_type").notNull().default("end_user"),
    stage: leadStageEnum("stage").notNull().default("new"),
    status: leadStatusEnum("status").notNull().default("active"),
    bookingDetailsPending: boolean("booking_details_pending")
      .notNull()
      .default(false),
    lostReason: text("lost_reason"),
    lostNote: text("lost_note"),
    source: campaignChannelEnum("source").notNull().default("landing_page"),
    adSet: text("ad_set"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    fbclid: text("fbclid"),
    gclid: text("gclid"),
    referrer: text("referrer"),
    tags: text("tags").array().notNull().default([]),
    score: integer("score").notNull().default(20),
    scoreBand: scoreBandEnum("score_band").notNull().default("warm"),
    scoreReasons: jsonb("score_reasons").$type<string[]>().notNull().default([]),
    interestedPlotIds: uuid("interested_plot_ids").array().notNull().default([]),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    slaBreachedAt: timestamp("sla_breached_at", { withTimezone: true }),
    isDemoSeed: boolean("is_demo_seed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("leads_org_id_idx").on(table.orgId),
    index("leads_contact_id_idx").on(table.contactId),
    index("leads_project_id_idx").on(table.projectId),
    index("leads_owner_id_idx").on(table.ownerId),
    index("leads_campaign_id_idx").on(table.campaignId),
    index("leads_stage_idx").on(table.stage),
    index("leads_source_idx").on(table.source),
    index("leads_status_idx").on(table.status),
    index("leads_created_at_idx").on(table.createdAt),
    index("leads_full_name_trgm_idx").using(
      "gin",
      table.fullName.op("gin_trgm_ops"),
    ),
    index("leads_locality_trgm_idx").using(
      "gin",
      table.locality.op("gin_trgm_ops"),
    ),
  ],
);

export const leadEvents = pgTable(
  "lead_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type").notNull(),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("lead_events_org_id_idx").on(table.orgId),
    index("lead_events_lead_id_idx").on(table.leadId),
    index("lead_events_created_at_idx").on(table.createdAt),
  ],
);

export const eventRegistrations = pgTable(
  "event_registrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    attendeeName: text("attendee_name").notNull(),
    phoneE164: text("phone_e164").notNull(),
    qrToken: text("qr_token").notNull().unique(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("event_registrations_org_id_idx").on(table.orgId),
    index("event_registrations_event_id_idx").on(table.eventId),
    index("event_registrations_lead_id_idx").on(table.leadId),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    assignedToId: text("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdById: text("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description"),
    taskType: text("task_type").notNull().default("follow_up"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: taskStatusEnum("status").notNull().default("open"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("tasks_org_id_idx").on(table.orgId),
    index("tasks_lead_id_idx").on(table.leadId),
    index("tasks_assigned_to_idx").on(table.assignedToId),
    index("tasks_due_at_idx").on(table.dueAt),
    index("tasks_status_idx").on(table.status),
  ],
);

export const siteVisits = pgTable(
  "site_visits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    assignedToId: text("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    slotLabel: text("slot_label").notNull(),
    capacity: integer("capacity").notNull().default(4),
    pickupPoint: text("pickup_point"),
    groupTripId: text("group_trip_id"),
    vehicleNotes: text("vehicle_notes"),
    outcome: visitOutcomeEnum("outcome").notNull().default("scheduled"),
    reminder24hSent: boolean("reminder_24h_sent").notNull().default(false),
    reminder2hSent: boolean("reminder_2h_sent").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("site_visits_org_id_idx").on(table.orgId),
    index("site_visits_lead_id_idx").on(table.leadId),
    index("site_visits_project_id_idx").on(table.projectId),
    index("site_visits_scheduled_at_idx").on(table.scheduledAt),
    index("site_visits_outcome_idx").on(table.outcome),
  ],
);

export const visitFeedback = pgTable(
  "visit_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    siteVisitId: uuid("site_visit_id")
      .notNull()
      .references(() => siteVisits.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    interestLevel: text("interest_level").notNull(),
    notes: text("notes"),
    submittedById: text("submitted_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("visit_feedback_org_id_idx").on(table.orgId),
    index("visit_feedback_visit_id_idx").on(table.siteVisitId),
    index("visit_feedback_lead_id_idx").on(table.leadId),
  ],
);
