CREATE TABLE IF NOT EXISTS "data_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "lead_id" uuid REFERENCES "leads"("id") ON DELETE SET NULL,
  "contact_id" uuid REFERENCES "contacts"("id") ON DELETE SET NULL,
  "request_type" text NOT NULL,
  "status" text NOT NULL DEFAULT 'requested',
  "subject_name" text NOT NULL,
  "subject_reference" text NOT NULL,
  "reason" text NOT NULL,
  "due_at" timestamptz NOT NULL,
  "approved_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "executed_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
  "approved_at" timestamptz,
  "executed_at" timestamptz,
  "created_by_id" text NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_requests_org_status_idx" ON "data_requests" ("org_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_requests_lead_idx" ON "data_requests" ("lead_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "data_requests_contact_idx" ON "data_requests" ("contact_id");
