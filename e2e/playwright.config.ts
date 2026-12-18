import path from "node:path";
import { config as loadEnv } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../backend/.env") });
const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) {
  throw new Error("DATABASE_URL_TEST is required for Playwright");
}
let testDatabaseName = "";
try {
  testDatabaseName = decodeURIComponent(
    new URL(testDatabaseUrl).pathname.replace(/^\/+/, ""),
  );
} catch {
  throw new Error("DATABASE_URL_TEST must be a valid PostgreSQL URL");
}
if (!testDatabaseName.endsWith("_test")) {
  throw new Error(
    `Refusing Playwright test database: "${testDatabaseName}" must end with _test`,
  );
}

const TEST_BACKEND_PORT = 4100;
const TEST_FRONTEND_PORT = 3100;

process.env.NODE_ENV = "test";
process.env.DATABASE_URL_TEST = testDatabaseUrl;
process.env.DATABASE_URL = testDatabaseUrl;
process.env.PORT = String(TEST_BACKEND_PORT);
process.env.BACKEND_URL = `http://localhost:${TEST_BACKEND_PORT}`;
process.env.FRONTEND_URL = `http://localhost:${TEST_FRONTEND_PORT}`;

export default defineConfig({
  globalSetup: "./global.setup.ts",
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${TEST_FRONTEND_PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "npm --prefix ../backend run dev",
      cwd: path.resolve(__dirname, "../backend"),
      url: `http://localhost:${TEST_BACKEND_PORT}/api/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        NODE_ENV: "test",
        PORT: String(TEST_BACKEND_PORT),
        DATABASE_URL_TEST: testDatabaseUrl,
        DATABASE_URL: testDatabaseUrl,
        FRONTEND_URL: `http://localhost:${TEST_FRONTEND_PORT}`,
        BETTER_AUTH_URL: `http://localhost:${TEST_FRONTEND_PORT}`,
        BACKEND_PUBLIC_URL: `http://localhost:${TEST_BACKEND_PORT}`,
        APP_URL: `http://localhost:${TEST_BACKEND_PORT}`,
      },
    },
    {
      command: `npx next dev -H localhost -p ${TEST_FRONTEND_PORT}`,
      cwd: path.resolve(__dirname, "../frontend"),
      url: `http://localhost:${TEST_FRONTEND_PORT}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        BACKEND_URL: `http://localhost:${TEST_BACKEND_PORT}`,
        NEXT_PUBLIC_APP_URL: `http://localhost:${TEST_FRONTEND_PORT}`,
        NEXT_DIST_DIR: ".next-e2e",
      },
    },
  ],
});
