import { getEnv } from "../config/env.js";
import { extractDatabaseName, requireTestDatabaseUrl } from "./client.js";
import { resetAndReseedDemoData } from "./seed/reset.js";

export function formatTestDatabaseLog(dbName: string): string {
  return `Test database: ${dbName}`;
}

export function getTestDatabaseUrl(): string {
  return requireTestDatabaseUrl(getEnv().DATABASE_URL_TEST);
}

export function getTestDatabaseName(): string {
  return extractDatabaseName(getTestDatabaseUrl());
}

export async function resetTestDatabase(options?: { logBanner?: boolean }) {
  const dbName = getTestDatabaseName();
  if (options?.logBanner !== false) {
    console.log(formatTestDatabaseLog(dbName));
  }
  return resetAndReseedDemoData({ confirmDatabase: dbName });
}
