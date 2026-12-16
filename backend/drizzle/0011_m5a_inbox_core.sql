-- M5a Inbox Core (Simulated Channels): enums, message/conversation fields, per-user read state, saved replies & indexes

CREATE TYPE "public"."conversation_status" AS ENUM ('open', 'closed');
CREATE TYPE "public"."message_kind" AS ENUM ('text', 'template', 'internal_note', 'system');

-- 1. Upgrade conversations: add contact_identity_id + status (open/closed), drop single unread_count & is_closed
ALTER TABLE "conversations"
  ADD COLUMN IF NOT EXISTS "contact_identity_id" uuid REFERENCES "public"."contact_identities"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "status" "public"."conversation_status" NOT NULL DEFAULT 'open';

UPDATE "conversations"
SET "status" = CASE
  WHEN "is_closed" = true THEN 'closed'::"public"."conversation_status"
  ELSE 'open'::"public"."conversation_status"
END;

ALTER TABLE "conversations"
  DROP COLUMN IF EXISTS "is_closed",
  DROP COLUMN IF EXISTS "unread_count";

CREATE INDEX IF NOT EXISTS "conversations_identity_idx" ON "conversations" ("contact_identity_id");
CREATE INDEX IF NOT EXISTS "conversations_status_idx" ON "conversations" ("status");
CREATE INDEX IF NOT EXISTS "conversations_org_status_last_msg_idx" ON "conversations" ("org_id", "status", "last_message_at");

-- 2. Message templates filter index
CREATE INDEX IF NOT EXISTS "message_templates_org_category_idx" ON "message_templates" ("org_id", "category");

-- 3. Upgrade messages: kind, rendered_variables snapshot, error_code, provider/client ids, delivery timestamps
ALTER TABLE "messages"
  ADD COLUMN IF NOT EXISTS "kind" "public"."message_kind" NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS "rendered_variables" jsonb,
  ADD COLUMN IF NOT EXISTS "error_code" text,
  ADD COLUMN IF NOT EXISTS "provider_message_id" text,
  ADD COLUMN IF NOT EXISTS "client_message_id" text,
  ADD COLUMN IF NOT EXISTS "sent_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "delivered_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "read_at" timestamp with time zone;

UPDATE "messages"
SET
  "kind" = CASE
    WHEN "direction" = 'internal_note'::"public"."message_direction" THEN 'internal_note'::"public"."message_kind"
    WHEN "template_id" IS NOT NULL THEN 'template'::"public"."message_kind"
    ELSE 'text'::"public"."message_kind"
  END,
  "provider_message_id" = COALESCE("provider_message_id", "external_message_id"),
  "sent_at" = COALESCE("sent_at", CASE WHEN "direction" = 'outbound'::"public"."message_direction" THEN "created_at" ELSE NULL END),
  "delivered_at" = COALESCE("delivered_at", CASE WHEN "direction" = 'outbound'::"public"."message_direction" AND "status" IN ('delivered', 'read') THEN "created_at" ELSE NULL END),
  "read_at" = COALESCE("read_at", CASE WHEN "status" = 'read' THEN "created_at" ELSE NULL END);

DROP INDEX IF EXISTS "messages_external_id_idx";
ALTER TABLE "messages" DROP COLUMN IF EXISTS "external_message_id";

CREATE INDEX IF NOT EXISTS "messages_conv_created_idx" ON "messages" ("conversation_id", "created_at", "id");
CREATE INDEX IF NOT EXISTS "messages_org_status_idx" ON "messages" ("org_id", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "messages_channel_provider_msg_uidx"
  ON "messages" ("channel", "provider_message_id")
  WHERE "provider_message_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "messages_conv_client_msg_uidx"
  ON "messages" ("conversation_id", "client_message_id")
  WHERE "client_message_id" IS NOT NULL;

-- 4. Per-user conversation read cursors (replaces shared unread_count)
CREATE TABLE IF NOT EXISTS "conversation_reads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "conversation_id" uuid NOT NULL REFERENCES "public"."conversations"("id") ON DELETE CASCADE,
  "last_read_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "conversation_reads_user_conv_uidx"
  ON "conversation_reads" ("user_id", "conversation_id");
CREATE INDEX IF NOT EXISTS "conversation_reads_org_user_idx"
  ON "conversation_reads" ("org_id", "user_id");
CREATE INDEX IF NOT EXISTS "conversation_reads_conv_idx"
  ON "conversation_reads" ("conversation_id");

-- 5. Saved replies (org-wide shared or personal per user)
CREATE TABLE IF NOT EXISTS "saved_replies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "owner_user_id" text REFERENCES "public"."users"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "saved_replies_org_id_idx"
  ON "saved_replies" ("org_id");
CREATE INDEX IF NOT EXISTS "saved_replies_org_owner_idx"
  ON "saved_replies" ("org_id", "owner_user_id");
