CREATE TYPE "public"."consent_purpose" AS ENUM('enquiry_contact', 'marketing_updates');--> statement-breakpoint
ALTER TABLE "consent_records" ADD COLUMN "purpose" "public"."consent_purpose" DEFAULT 'marketing_updates' NOT NULL;--> statement-breakpoint
UPDATE "consent_records" SET "purpose" = 'marketing_updates';--> statement-breakpoint
ALTER TABLE "consent_records" ALTER COLUMN "purpose" DROP DEFAULT;
