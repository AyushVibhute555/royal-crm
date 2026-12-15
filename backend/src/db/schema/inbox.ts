import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./auth.js";
import { contacts, leads } from "./crm.js";
import {
  languageEnum,
  messageChannelEnum,
  messageDirectionEnum,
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
    assignedToId: text("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    channel: messageChannelEnum("channel").notNull().default("whatsapp"),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastMessagePreview: text("last_message_preview"),
    unreadCount: integer("unread_count").notNull().default(0),
    isClosed: boolean("is_closed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("conversations_org_id_idx").on(table.orgId),
    index("conversations_lead_id_idx").on(table.leadId),
    index("conversations_contact_id_idx").on(table.contactId),
    index("conversations_assigned_to_idx").on(table.assignedToId),
    index("conversations_channel_idx").on(table.channel),
    index("conversations_last_message_idx").on(table.lastMessageAt),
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
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("message_templates_org_id_idx").on(table.orgId),
    index("message_templates_language_idx").on(table.language),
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
    status: messageStatusEnum("status").notNull().default("sent"),
    body: text("body").notNull(),
    mediaUrl: text("media_url"),
    mediaType: text("media_type"),
    externalMessageId: text("external_message_id"),
    errorMessage: text("error_message"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_org_id_idx").on(table.orgId),
    index("messages_conversation_id_idx").on(table.conversationId),
    index("messages_external_id_idx").on(table.externalMessageId),
    index("messages_created_at_idx").on(table.createdAt),
  ],
);
