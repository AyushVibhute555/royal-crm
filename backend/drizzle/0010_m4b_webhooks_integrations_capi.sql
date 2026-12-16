CREATE TYPE "public"."integration_event_status" AS ENUM('received', 'processed', 'duplicate', 'failed');--> statement-breakpoint

ALTER TABLE "capi_events" ADD COLUMN "event_id" text;--> statement-breakpoint
UPDATE "capi_events" SET "event_id" = "id"::text WHERE "event_id" IS NULL;--> statement-breakpoint
DELETE FROM "capi_events" a
USING (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "lead_id", "event_name" ORDER BY "created_at" ASC, "id" ASC) AS rn
  FROM "capi_events"
  WHERE "lead_id" IS NOT NULL
) d
WHERE a."id" = d."id" AND d.rn > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "capi_events_lead_event_name_uidx" ON "capi_events" USING btree ("lead_id", "event_name") WHERE "lead_id" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "integration_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid,
	"provider" text NOT NULL,
	"event_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "integration_event_status" DEFAULT 'received' NOT NULL,
	"error" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"replay_count" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
ALTER TABLE "integration_events" ADD CONSTRAINT "integration_events_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "integration_events_provider_event_key_uidx" ON "integration_events" USING btree ("provider", "event_key");--> statement-breakpoint
CREATE INDEX "integration_events_provider_status_received_idx" ON "integration_events" USING btree ("provider", "status", "received_at");--> statement-breakpoint

CREATE TABLE "simulated_meta_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"leadgen_id" text NOT NULL,
	"form_id" text NOT NULL,
	"form_name" text NOT NULL,
	"page_id" text NOT NULL,
	"campaign_ext_id" text,
	"adset_ext_id" text,
	"ad_ext_id" text,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"city" text,
	"locality" text,
	"budget_text" text,
	"preferred_language" "preferred_language" DEFAULT 'en' NOT NULL,
	"field_data" jsonb NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "simulated_meta_leads" ADD CONSTRAINT "simulated_meta_leads_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "simulated_meta_leads_leadgen_id_uidx" ON "simulated_meta_leads" USING btree ("leadgen_id");--> statement-breakpoint
CREATE INDEX "simulated_meta_leads_org_id_idx" ON "simulated_meta_leads" USING btree ("org_id");
