ALTER TYPE "public"."campaign_channel" ADD VALUE 'import';--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "booking_details_pending" boolean DEFAULT false NOT NULL;