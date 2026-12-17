import path from "node:path";
import { randomBytes } from "node:crypto";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { ensureFixtureUser } from "../../backend/scripts/create-user";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const TEST_EMAIL = "e2e-m0-check@royalinfra.demo";
const TEST_PASSWORD = `M0Test!${randomBytes(8).toString("hex")}`;
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:4000";

test.describe("M0 Foundation", () => {
  let pool: Pool;

  test.beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await ensureFixtureUser({
      email: TEST_EMAIL,
      name: "M0 Verification Admin",
      password: TEST_PASSWORD,
      role: "owner_admin",
    });
  });

  test.afterAll(async () => {
    const userRes = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [TEST_EMAIL],
    );
    const userId = userRes.rows[0]?.id;
    if (userId) {
      await pool.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
      await pool.query("DELETE FROM accounts WHERE user_id = $1", [userId]);
      await pool.query("UPDATE users SET is_active = false WHERE id = $1", [
        userId,
      ]);
    }
    await pool.query("DELETE FROM rate_limits");
    await pool.end();
  });

  test("health and readiness endpoints report connected PostgreSQL database", async ({
    request,
  }) => {
    const proxyReady = await request.get("/api/ready");
    expect(proxyReady.status()).toBe(200);
    expect(await proxyReady.json()).toEqual({
      status: "ok",
      database: "connected",
    });

    const directHealth = await request.get(`${BACKEND_URL}/api/health`);
    expect(directHealth.status()).toBe(200);
    expect(await directHealth.json()).toEqual({
      status: "ok",
      service: "royal-infra-crm-backend",
    });
  });

  test("unauthenticated CRM route redirects to /login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("heading", { name: "Sign in to your workspace" }),
    ).toBeVisible();
  });

  test("stale or revoked session cookie does not cause redirect loop on /dashboard", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: "stale-invalid-session-token-from-previous-run",
        domain: "localhost",
        path: "/",
      },
    ]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("heading", { name: "Sign in to your workspace" }),
    ).toBeVisible();
  });

  test("public sign-up endpoint is disabled", async ({ request }) => {
    const response = await request.post("/api/auth/sign-up/email", {
      data: {
        name: "Unauthorized User",
        email: "unauth@example.com",
        password: "Password123!",
      },
    });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
  });

  test("login, app shell, sidebar collapse, theme toggle, and zero console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto("/login");
    await page.getByLabel("Work email").fill(TEST_EMAIL);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: "Executive Overview" }),
    ).toBeVisible();
    await expect(page.getByText(/Core Shell · M1|Foundation · M0/)).toBeVisible();

    // Collapse & expand sidebar
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(
      page.getByRole("button", { name: "Expand sidebar" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Expand sidebar" }).click();

    // Toggle dark theme
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await page.getByRole("menuitem", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // Toggle back to light theme
    await page.getByRole("button", { name: "Toggle color theme" }).click();
    await page.getByRole("menuitem", { name: "Light" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    // Navigate to a secondary shell route
    await page.getByRole("link", { name: "Security Centre" }).click();
    await expect(page).toHaveURL(/\/security/);
    await expect(
      page.getByRole("heading", { name: "Security & Privacy Centre", exact: true }),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("sign-in route enforces rate limit after repeated attempts", async ({
    request,
  }) => {
    let sawRateLimit = false;
    for (let i = 0; i < 12; i += 1) {
      const response = await request.post("/api/auth/sign-in/email", {
        headers: {
          "x-forwarded-for": "198.51.100.77",
        },
        data: {
          email: TEST_EMAIL,
          password: "wrong-password-123",
        },
      });
      if (response.status() === 429) {
        sawRateLimit = true;
        break;
      }
    }
    expect(sawRateLimit).toBe(true);
  });
});
