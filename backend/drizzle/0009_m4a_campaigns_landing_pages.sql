ALTER TABLE "campaigns" ADD COLUMN "utm_key" text;--> statement-breakpoint
UPDATE "campaigns"
SET "utm_key" = LOWER(
  TRIM(
    BOTH '-' FROM REGEXP_REPLACE(
      COALESCE(NULLIF("external_campaign_id", ''), "name"),
      '[^a-zA-Z0-9]+',
      '-',
      'g'
    )
  )
) || '-' || SUBSTRING("id"::text, 1, 6)
WHERE "utm_key" IS NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ALTER COLUMN "utm_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ALTER COLUMN "budget_inr" SET DATA TYPE bigint USING "budget_inr"::bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "campaigns_org_utm_key_uidx" ON "campaigns" USING btree ("org_id","utm_key");--> statement-breakpoint

ALTER TABLE "ad_spend_daily" ADD COLUMN "spend_paise" bigint;--> statement-breakpoint
UPDATE "ad_spend_daily" SET "spend_paise" = ROUND("spend_inr" * 100)::bigint WHERE "spend_paise" IS NULL;--> statement-breakpoint
ALTER TABLE "ad_spend_daily" ALTER COLUMN "spend_paise" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ad_spend_daily" ADD COLUMN "source" text DEFAULT 'seed' NOT NULL;--> statement-breakpoint
ALTER TABLE "ad_spend_daily" ADD COLUMN "note_label" text;--> statement-breakpoint

DO $$
DECLARE
  merged_rows integer;
BEGIN
  WITH grouped AS (
    SELECT
      "org_id",
      "campaign_id",
      COALESCE("creative_id", '00000000-0000-0000-0000-000000000000'::uuid) AS creative_key,
      "spend_date",
      (ARRAY_AGG("id" ORDER BY "created_at" ASC, "id" ASC))[1] AS keep_id,
      SUM("spend_paise")::bigint AS total_paise,
      SUM("impressions")::integer AS total_impressions,
      SUM("clicks")::integer AS total_clicks,
      SUM("reported_leads")::integer AS total_reported
    FROM "ad_spend_daily"
    GROUP BY 1, 2, 3, 4
    HAVING COUNT(*) > 1
  ),
  upd AS (
    UPDATE "ad_spend_daily" a
    SET
      "spend_paise" = g.total_paise,
      "impressions" = g.total_impressions,
      "clicks" = g.total_clicks,
      "reported_leads" = g.total_reported
    FROM grouped g
    WHERE a."id" = g.keep_id
    RETURNING a."id"
  ),
  del AS (
    DELETE FROM "ad_spend_daily" a
    USING grouped g
    WHERE a."org_id" = g."org_id"
      AND a."campaign_id" = g."campaign_id"
      AND COALESCE(a."creative_id", '00000000-0000-0000-0000-000000000000'::uuid) = g.creative_key
      AND a."spend_date" = g."spend_date"
      AND a."id" <> g.keep_id
    RETURNING a."id"
  )
  SELECT COUNT(*) INTO merged_rows FROM del;
  RAISE NOTICE 'M4a migration 0009 merged % duplicate ad_spend_daily row(s)', COALESCE(merged_rows, 0);
END $$;--> statement-breakpoint

ALTER TABLE "ad_spend_daily" DROP COLUMN "spend_inr";--> statement-breakpoint
CREATE UNIQUE INDEX "ad_spend_daily_org_camp_creative_date_uidx" ON "ad_spend_daily" USING btree ("org_id","campaign_id",(COALESCE("creative_id", '00000000-0000-0000-0000-000000000000'::uuid)),"spend_date");--> statement-breakpoint

ALTER TABLE "landing_pages" ADD COLUMN "published_title" text;--> statement-breakpoint
ALTER TABLE "landing_pages" ADD COLUMN "published_content_json" jsonb;--> statement-breakpoint
ALTER TABLE "landing_pages" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "landing_pages" ADD COLUMN "unpublished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "landing_pages" ALTER COLUMN "is_published" SET DEFAULT false;--> statement-breakpoint
UPDATE "landing_pages"
SET
  "published_title" = "title",
  "published_content_json" = "content_json",
  "published_at" = "created_at"
WHERE "is_published" = true AND "published_content_json" IS NULL;--> statement-breakpoint

ALTER TABLE "leads" ADD COLUMN "referrer" text;--> statement-breakpoint
ALTER TABLE "consent_records" ADD COLUMN "notice_hash" text;--> statement-breakpoint
ALTER TABLE "consent_records" ADD COLUMN "page_slug" text;--> statement-breakpoint
ALTER TABLE "consent_records" ADD COLUMN "ip_hmac" text;--> statement-breakpoint
ALTER TABLE "consent_records" ADD COLUMN "user_agent" text;--> statement-breakpoint

CREATE TABLE "public_submission_rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone_hmac" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX "public_sub_rate_phone_time_idx" ON "public_submission_rate_limits" USING btree ("phone_hmac","submitted_at");
