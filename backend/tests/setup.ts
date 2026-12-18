/* eslint-disable no-restricted-properties */
import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, getDb, requireTestDatabaseUrl, extractDatabaseName } from "../src/db/client.js";
import { resetAndReseedDemoData } from "../src/db/seed/reset.js";

export default async function setup() {
  process.env.NODE_ENV = "test";
  const testUrl = requireTestDatabaseUrl(process.env.DATABASE_URL_TEST);
  process.env.DATABASE_URL_TEST = testUrl;
  process.env.DATABASE_URL = testUrl;
  const dbName = extractDatabaseName(testUrl);
  console.log(`Vitest test database: ${dbName}`);
  const db = getDb();
  const dirname = path.dirname(fileURLToPath(import.meta.url));
  await migrate(db, { migrationsFolder: path.resolve(dirname, "../drizzle") });
  await resetAndReseedDemoData({ confirmDatabase: dbName });
  await closePool();
  return async () => {
    await closePool();
  };
}
