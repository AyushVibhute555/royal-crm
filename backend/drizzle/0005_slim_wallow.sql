CREATE TABLE "inventory_holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"asset_type" text NOT NULL,
	"plot_id" uuid,
	"parcel_id" uuid,
	"lead_id" uuid NOT NULL,
	"held_by_user_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"release_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_holds_single_asset_chk" CHECK (("inventory_holds"."asset_type" = 'plot' AND "inventory_holds"."plot_id" IS NOT NULL AND "inventory_holds"."parcel_id" IS NULL) OR ("inventory_holds"."asset_type" = 'parcel' AND "inventory_holds"."parcel_id" IS NOT NULL AND "inventory_holds"."plot_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "parcels" ALTER COLUMN "price_per_sqft" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "parcels" ALTER COLUMN "total_price_inr" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "plots" ALTER COLUMN "price_per_sqft" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "plots" ALTER COLUMN "total_price_inr" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "starting_price_inr" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "parcels" ADD COLUMN "held_by_user_id" text;--> statement-breakpoint
ALTER TABLE "plots" ADD COLUMN "held_by_user_id" text;--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_held_by_user_id_users_id_fk" FOREIGN KEY ("held_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_holds_org_id_idx" ON "inventory_holds" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "inventory_holds_user_active_idx" ON "inventory_holds" USING btree ("held_by_user_id","released_at");--> statement-breakpoint
CREATE INDEX "inventory_holds_lead_idx" ON "inventory_holds" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_holds_active_plot_uidx" ON "inventory_holds" USING btree ("plot_id") WHERE "inventory_holds"."released_at" IS NULL AND "inventory_holds"."plot_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_holds_active_parcel_uidx" ON "inventory_holds" USING btree ("parcel_id") WHERE "inventory_holds"."released_at" IS NULL AND "inventory_holds"."parcel_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_held_by_user_id_users_id_fk" FOREIGN KEY ("held_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_held_by_user_id_users_id_fk" FOREIGN KEY ("held_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;