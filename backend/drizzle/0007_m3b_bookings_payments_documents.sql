CREATE TYPE "public"."booking_status" AS ENUM('confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_entry_type" AS ENUM('payment', 'reversal');--> statement-breakpoint
CREATE TYPE "public"."payment_mode" AS ENUM('upi', 'neft_rtgs', 'cheque', 'card', 'other');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('cost_sheet', 'booking_acknowledgement', 'project_brochure', 'project_layout_sheet', 'project_approvals_checklist');--> statement-breakpoint

DO $$
DECLARE
  removed_count integer;
BEGIN
  DELETE FROM "payments";
  GET DIAGNOSTICS removed_count = ROW_COUNT;
  RAISE NOTICE 'M3b migration 0007 removed % pre-M3b stub payment row(s)', removed_count;
END $$;--> statement-breakpoint

ALTER TABLE "bookings" ADD COLUMN "asset_type" text DEFAULT 'plot' NOT NULL;--> statement-breakpoint
UPDATE "bookings" SET "asset_type" = CASE WHEN "parcel_id" IS NOT NULL THEN 'parcel' ELSE 'plot' END;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "base_price_inr" bigint;--> statement-breakpoint
UPDATE "bookings" SET "base_price_inr" = "agreed_price_inr"::bigint WHERE "base_price_inr" IS NULL;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "base_price_inr" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "discount_inr" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "discount_reason" text;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "agreed_price_inr" SET DATA TYPE bigint USING "agreed_price_inr"::bigint;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "token_amount_inr" SET DATA TYPE bigint USING "token_amount_inr"::bigint;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "schedule_template" text DEFAULT 'phased' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "status" TYPE "public"."booking_status" USING (CASE WHEN "status" = 'cancelled' THEN 'cancelled'::"public"."booking_status" ELSE 'confirmed'::"public"."booking_status" END);--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "status" SET DEFAULT 'confirmed';--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancelled_by_id" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "idempotency_hash" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_single_asset_chk" CHECK ((("bookings"."asset_type" = 'plot' AND "bookings"."plot_id" IS NOT NULL AND "bookings"."parcel_id" IS NULL) OR ("bookings"."asset_type" = 'parcel' AND "bookings"."parcel_id" IS NOT NULL AND "bookings"."plot_id" IS NULL)));--> statement-breakpoint
CREATE INDEX "bookings_status_idx" ON "bookings" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_org_number_uidx" ON "bookings" USING btree ("org_id","booking_number");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_active_plot_uidx" ON "bookings" USING btree ("plot_id") WHERE "bookings"."status" = 'confirmed' AND "bookings"."plot_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_active_parcel_uidx" ON "bookings" USING btree ("parcel_id") WHERE "bookings"."status" = 'confirmed' AND "bookings"."parcel_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_idempotency_uidx" ON "bookings" USING btree ("org_id","booked_by_id","idempotency_key") WHERE "bookings"."idempotency_key" IS NOT NULL AND "bookings"."booked_by_id" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "booking_sequences" (
	"org_id" uuid NOT NULL,
	"fiscal_year" integer NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "booking_sequences_pk" PRIMARY KEY("org_id","fiscal_year")
);--> statement-breakpoint
ALTER TABLE "booking_sequences" ADD CONSTRAINT "booking_sequences_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE TABLE "booking_installments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"milestone_name" text NOT NULL,
	"due_date" date NOT NULL,
	"amount_inr" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_installments_positive_chk" CHECK ("booking_installments"."amount_inr" > 0)
);--> statement-breakpoint
ALTER TABLE "booking_installments" ADD CONSTRAINT "booking_installments_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_installments" ADD CONSTRAINT "booking_installments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_installments_org_id_idx" ON "booking_installments" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "booking_installments_booking_id_idx" ON "booking_installments" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_installments_due_date_idx" ON "booking_installments" USING btree ("due_date");--> statement-breakpoint

DROP INDEX IF EXISTS "payments_status_idx";--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_booking_id_bookings_id_fk";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "milestone_name";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "due_date";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."payment_status";--> statement-breakpoint

ALTER TABLE "payments" ADD COLUMN "installment_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "entry_type" "public"."payment_entry_type" DEFAULT 'payment' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reverses_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "amount_inr" SET DATA TYPE bigint USING "amount_inr"::bigint;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "payment_mode" "public"."payment_mode" NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "reference_no" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "paid_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "paid_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "recorded_by_id" text;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_installment_id_booking_installments_id_fk" FOREIGN KEY ("installment_id") REFERENCES "public"."booking_installments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reverses_payment_id_payments_id_fk" FOREIGN KEY ("reverses_payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_entry_amount_chk" CHECK ((("payments"."entry_type" = 'payment' AND "payments"."amount_inr" > 0 AND "payments"."reverses_payment_id" IS NULL) OR ("payments"."entry_type" = 'reversal' AND "payments"."amount_inr" < 0 AND "payments"."reverses_payment_id" IS NOT NULL)));--> statement-breakpoint
CREATE INDEX "payments_paid_at_idx" ON "payments" USING btree ("paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_reverses_payment_uidx" ON "payments" USING btree ("reverses_payment_id") WHERE "payments"."reverses_payment_id" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "document_sequences" (
	"org_id" uuid NOT NULL,
	"fiscal_year" integer NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "document_sequences_pk" PRIMARY KEY("org_id","fiscal_year")
);--> statement-breakpoint
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_number" text NOT NULL,
	"document_type" "public"."document_type" NOT NULL,
	"lead_id" uuid,
	"booking_id" uuid,
	"project_id" uuid,
	"plot_id" uuid,
	"parcel_id" uuid,
	"title" text NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"generated_by_id" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_generated_by_id_users_id_fk" FOREIGN KEY ("generated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_org_id_idx" ON "documents" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "documents_lead_id_idx" ON "documents" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "documents_booking_id_idx" ON "documents" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "documents_project_id_idx" ON "documents" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_org_number_uidx" ON "documents" USING btree ("org_id","document_number");--> statement-breakpoint

CREATE OR REPLACE FUNCTION prevent_payment_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payments is append-only: % operations are not allowed', TG_OP;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS payments_append_only_trg ON "payments";--> statement-breakpoint
CREATE TRIGGER payments_append_only_trg
BEFORE UPDATE OR DELETE ON "payments"
FOR EACH ROW
EXECUTE FUNCTION prevent_payment_mutation();--> statement-breakpoint

CREATE OR REPLACE FUNCTION prevent_installment_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'booking_installments are immutable after creation: % operations are not allowed', TG_OP;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS booking_installments_immutable_trg ON "booking_installments";--> statement-breakpoint
CREATE TRIGGER booking_installments_immutable_trg
BEFORE UPDATE OR DELETE ON "booking_installments"
FOR EACH ROW
EXECUTE FUNCTION prevent_installment_mutation();
