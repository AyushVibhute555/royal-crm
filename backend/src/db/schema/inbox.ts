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
import { contactIdentities, contacts, leads } from "./crm.js";
import {
  conversationStatusEnum,
  languageEnum,
  messageChannelEnum,
  messageDirectionEnum,
  messageKindEnum,
  messageStatusEnum,
  templateCategoryEnum,
} from "./enums.js";

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    contactIdentityId: uuid("contact_identity_id").references(
      () => contactIdentities.id,
      { onDelete: "set null" },
    ),
    assignedToId: text("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    channel: messageChannelEnum("channel").notNull().default("whatsapp"),
    status: conversationStatusEnum("status").notNull().default("open"),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastMessagePreview: text("last_message_preview"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("conversations_org_id_idx").on(table.orgId),
    index("conversations_lead_id_idx").on(table.leadId),
    index("conversations_contact_id_idx").on(table.contactId),
    index("conversations_identity_idx").on(table.contactIdentityId),
    index("conversations_assigned_to_idx").on(table.assignedToId),
    index("conversations_channel_idx").on(table.channel),
    index("conversations_status_idx").on(table.status),
    index("conversations_last_message_idx").on(table.lastMessageAt),
    index("conversations_org_status_last_msg_idx").on(
      table.orgId,
      table.status,
      table.lastMessageAt,
    ),
  ],
);

export const messageTemplates = pgTable(
  "message_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: templateCategoryEnum("category").notNull().default("utility"),
    language: languageEnum("language").notNull().default("en"),
    body: text("body").notNull(),
    variables: text("variables").array().notNull().default([]),
    isReraRequired: boolean("is_rera_required").notNull().default(false),
    needsNativeReview: boolean("needs_native_review").notNull().default(false),
    providerTemplateName: text("provider_template_name"),
    version: integer("version").notNull().default(1),
    isActive: boolean("is_active").notNull().default(true),
    supersedesTemplateId: uuid("supersedes_template_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("message_templates_org_id_idx").on(table.orgId),
    index("message_templates_language_idx").on(table.language),
    index("message_templates_org_category_idx").on(table.orgId, table.category),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderUserId: text("sender_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    templateId: uuid("template_id").references(() => messageTemplates.id, {
      onDelete: "set null",
    }),
    channel: messageChannelEnum("channel").notNull().default("whatsapp"),
    direction: messageDirectionEnum("direction").notNull(),
    kind: messageKindEnum("kind").notNull().default("text"),
    status: messageStatusEnum("status").notNull().default("sent"),
    body: text("body").notNull(),
    renderedVariables: jsonb("rendered_variables"),
    mediaUrl: text("media_url"),
    mediaType: text("media_type"),
    providerMessageId: text("provider_message_id"),
    clientMessageId: text("client_message_id"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    metadata: jsonb("metadata"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("messages_org_id_idx").on(table.orgId),
    index("messages_conversation_id_idx").on(table.conversationId),
    index("messages_conv_created_idx").on(
      table.conversationId,
      table.createdAt,
      table.id,
    ),
    index("messages_org_status_idx").on(table.orgId, table.status),
    index("messages_created_at_idx").on(table.createdAt),
    uniqueIndex("messages_channel_provider_msg_uidx")
      .on(table.channel, table.providerMessageId)
      .where(sql`${table.providerMessageId} IS NOT NULL`),
    uniqueIndex("messages_conv_client_msg_uidx")
      .on(table.conversationId, table.clientMessageId)
      .where(sql`${table.clientMessageId} IS NOT NULL`),
  ],
);

export const conversationReads = pgTable(
  "conversation_reads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("conversation_reads_user_conv_uidx").on(
      table.userId,
      table.conversationId,
    ),
    index("conversation_reads_org_user_idx").on(table.orgId, table.userId),
    index("conversation_reads_conv_idx").on(table.conversationId),
  ],
);

export const savedReplies = pgTable(
  "saved_replies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("saved_replies_org_id_idx").on(table.orgId),
    index("saved_replies_org_owner_idx").on(table.orgId, table.ownerUserId),
  ],
);
