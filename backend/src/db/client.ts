import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.js";
import { getEnv } from "../config/env.js";

const globalForDb = globalThis as unknown as {
  pgPool: Pool | undefined;
};

export function extractDatabaseName(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    return decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    const match = databaseUrl.match(/\/([^/?#]+)(?:\?|$)/);
    return match?.[1] ?? "";
  }
}

export function requireTestDatabaseUrl(databaseUrlTest: string | undefined): string {
  if (!databaseUrlTest) {
    throw new Error("DATABASE_URL_TEST is required when NODE_ENV=test");
  }
  const name = extractDatabaseName(databaseUrlTest);
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing test database: "${name}" must end with _test`);
  }
  return databaseUrlTest;
}

function createPool(): Pool {
  const env = getEnv();
  const connectionString = env.NODE_ENV === "test"
    ? requireTestDatabaseUrl(env.DATABASE_URL_TEST)
    : env.DATABASE_URL;
  return new Pool({
    connectionString,
    max: 10,
  });
}

export function getPool(): Pool {
  if (!globalForDb.pgPool) {
    globalForDb.pgPool = createPool();
  }
  return globalForDb.pgPool;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}

export async function closePool(): Promise<void> {
  if (globalForDb.pgPool) {
    await globalForDb.pgPool.end();
    globalForDb.pgPool = undefined;
  }
}

export type Database = ReturnType<typeof getDb>;
