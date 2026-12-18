import { sql } from "drizzle-orm";
import { getEnv } from "../../config/env.js";
import { getDb, requireTestDatabaseUrl } from "../client.js";
import { assertSeedAllowed, runDemoSeed } from "./index.js";

/**
 * Extracts only the PostgreSQL database name from DATABASE_URL without logging
 * hostnames, usernames, or passwords.
 */
export function extractDatabaseName(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    const name = parsed.pathname.replace(/^\/+/, "").trim();
    if (name) return name;
  } catch {
    // Fallback regex for non-standard URI variants
    const match = databaseUrl.match(/\/([^/?#]+)(?:\?|$)/);
    if (match?.[1]) return match[1].trim();
  }
  throw new Error("Could not determine target database name from DATABASE_URL");
}

export interface ResetDemoOptions {
  confirmDatabase?: string;
}

/**
 * Full DEMO_MODE-only reset & reseed using `TRUNCATE ... CASCADE`.
 * Requires `confirmDatabase` matching the target database name in DATABASE_URL
 * (`--confirm=<dbName>` on CLI) and is never mounted on normal app routes.
 */
export async function resetAndReseedDemoData(
  options: ResetDemoOptions = {},
) {
  const env = getEnv();
  assertSeedAllowed(env);

  const targetUrl =
    env.NODE_ENV === "test"
      ? requireTestDatabaseUrl(env.DATABASE_URL_TEST)
      : env.DATABASE_URL;
  const targetDb = extractDatabaseName(targetUrl);
  console.log(`Reset target database: ${targetDb}`);

  if (options.confirmDatabase !== targetDb) {
    throw new Error(
      `Refusing reset: pass --confirm=${targetDb} (confirmDatabase="${targetDb}") to confirm resetting database "${targetDb}".`,
    );
  }

  const db = getDb();
  await db.execute(
    sql.raw(`
      TRUNCATE TABLE
        "visit_feedback",
        "site_visits",
        "event_registrations",
        "events",
        "conversation_reads",
        "saved_replies",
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
        "public_submission_rate_limits",
        "inventory_holds",
        "plots",
        "parcels",
        "layouts",
        "projects",
        "settings",
        "saved_views",
        "integration_events",
        "simulated_meta_leads",
        "integration_status",
        "audit_logs"
      RESTART IDENTITY CASCADE;
    `),
  );

  return runDemoSeed();
}
