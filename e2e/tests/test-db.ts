import { execSync } from "node:child_process";
import path from "node:path";
import { Pool } from "pg";

export const TEST_BACKEND_PORT = 4100;
export const TEST_FRONTEND_PORT = 3100;
export const E2E_BACKEND_URL = `http://localhost:${TEST_BACKEND_PORT}`;
export const E2E_FRONTEND_URL = `http://localhost:${TEST_FRONTEND_PORT}`;

const BACKEND_DIR = path.resolve(__dirname, "../../backend");

export function getE2eTestDatabaseUrl(): string {
  const testDatabaseUrl = process.env.DATABASE_URL_TEST;
  if (!testDatabaseUrl) {
    throw new Error("DATABASE_URL_TEST is required for Playwright E2E tests");
  }
  const dbName = decodeURIComponent(
    new URL(testDatabaseUrl).pathname.replace(/^\/+/, ""),
  );
  if (!dbName.endsWith("_test")) {
    throw new Error(
      `Refusing Playwright test database: "${dbName}" must end with _test`,
    );
  }
  return testDatabaseUrl;
}

export function getE2eTestDatabaseName(): string {
  return decodeURIComponent(
    new URL(getE2eTestDatabaseUrl()).pathname.replace(/^\/+/, ""),
  );
}

export function createE2eTestPool(): Pool {
  return new Pool({ connectionString: getE2eTestDatabaseUrl() });
}

export function resetE2eTestDatabase(): void {
  const dbName = getE2eTestDatabaseName();
  const testUrl = getE2eTestDatabaseUrl();
  execSync(`npm run db:seed:reset -- --confirm=${dbName}`, {
    cwd: BACKEND_DIR,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL_TEST: testUrl,
      DATABASE_URL: testUrl,
    },
  });
}
