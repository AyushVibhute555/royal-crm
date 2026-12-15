import "dotenv/config";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { ensureFixtureUser } from "../../src/server/db/fixture-user";
import * as schema from "../../src/server/db/schema";
import { accounts, rateLimits, sessions, users } from "../../src/server/db/schema";

const TEST_EMAIL = "e2e-m0-check@royalinfra.demo";
const TEST_PASSWORD = `M0Test!${randomBytes(8).toString("hex")}`;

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
    const db = drizzle(pool, { schema });
    const [testUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, TEST_EMAIL))
      .limit(1);
    if (testUser) {
      await db.delete(sessions).where(eq(sessions.userId, testUser.id));
      await db.delete(accounts).where(eq(accounts.userId, testUser.id));
      await db
        .update(users)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(users.id, testUser.id));
    }
    await db.delete(rateLimits);
    await pool.end();
  });

  test("health endpoint reports connected PostgreSQL database", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ status: "ok", database: "connected" });
  });

  test("unauthenticated CRM route redirects to /login", async ({ page }) => {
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
