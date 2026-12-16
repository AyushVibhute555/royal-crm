import { sql } from "drizzle-orm";
import { getEnv } from "../../config/env.js";
import { getDb } from "../client.js";
import { assertSeedAllowed, runDemoSeed } from "./index.js";

/**
 * Full DEMO_MODE-only reset & reseed using `TRUNCATE ... CASCADE`.
 * Row-level append-only triggers (`payments_append_only_trg`,
 * `booking_installments_immutable_trg`, `audit_logs_append_only_trg`) block
 * UPDATE/DELETE, whereas TRUNCATE clears demo tables cleanly inside a
 * controlled reset without exposing any destructive route on the public API.
 */
export async function resetAndReseedDemoData() {
  const env = getEnv();
  assertSeedAllowed(env);

  const db = getDb();
  await db.execute(
    sql.raw(`
      TRUNCATE TABLE
        "visit_feedback",
        "site_visits",
        "event_registrations",
        "events",
        "messages",
        "message_templates",
        "conversations",
        "documents",
        "document_sequences",
        "payments",
        "booking_installments",
        "bookings",
        "booking_sequences",
        "tasks",
        "lead_events",
        "consent_records",
        "capi_events",
        "automation_runs",
        "automation_rules",
        "scheduled_jobs",
        "notifications",
        "leads",
        "contact_identities",
        "contacts",
        "ad_spend_daily",
        "creatives",
        "landing_pages",
        "campaigns",
        "inventory_holds",
        "plots",
        "parcels",
        "layouts",
        "projects",
        "settings",
        "saved_views",
        "integration_status",
        "audit_logs"
      RESTART IDENTITY CASCADE;
    `),
  );

  return runDemoSeed();
}
