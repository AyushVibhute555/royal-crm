/* eslint-disable no-restricted-properties */
import "dotenv/config";
import pg from "pg";
import { extractDatabaseName } from "../src/db/client.js";

async function main() {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error("DATABASE_URL_TEST is required");
  const name = extractDatabaseName(testUrl);
  if (!name.endsWith("_test")) throw new Error(`Test database name must end with _test: ${name}`);
  const url = new URL(testUrl);
  url.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (exists.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${name.replaceAll("\"", "\"\"")}"`);
  }
  console.log(`Test database ready: ${name}`);
  await admin.end();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Could not create test database");
  process.exit(1);
});
