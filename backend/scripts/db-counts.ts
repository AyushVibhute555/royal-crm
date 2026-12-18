/* eslint-disable no-restricted-properties */
import "dotenv/config";
import pg from "pg";
import { extractDatabaseName, requireTestDatabaseUrl } from "../src/db/client.js";

async function main() {
  const testMode = process.env.NODE_ENV === "test";
  const connectionString = testMode
    ? requireTestDatabaseUrl(process.env.DATABASE_URL_TEST)
    : process.env.DATABASE_URL;
  if (!connectionString) throw new Error(testMode ? "DATABASE_URL_TEST is required" : "DATABASE_URL is required");
  const name = extractDatabaseName(connectionString);
  const client = new pg.Client({ connectionString });
  await client.connect();
  const result = await client.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name",
  );
  console.log(`Database: ${name}`);
  for (const row of result.rows as Array<{ table_name: string }>) {
    const count = await client.query(
      `SELECT count(*)::int AS count FROM "${row.table_name}"`,
    );
    console.log(`${row.table_name}=${count.rows[0].count}`);
  }
  await client.end();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "db counts failed");
  process.exit(1);
});
