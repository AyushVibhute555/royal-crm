import "dotenv/config";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb, getPool } from "../../src/server/db";
import { ensureFixtureUser } from "../../src/server/db/fixture-user";
import { rateLimits, users } from "../../src/server/db/schema";

const TEST_EMAIL = "e2e-m0-check@royalinfra.demo";
const TEST_PASSWORD = `M0Test!${randomBytes(8).toString("hex")}`;

test.describe("M0 Foundation", () => {
  test.beforeAll(async () => {
    await ensureFixtureUser({
      email: TEST_EMAIL,
      name: "M0 Verification Admin",
      password: TEST_PASSWORD,
      role: "owner_admin",
    });
  });

  test.afterAll(async () => {
    const db = getDb();
    await db.delete(users).where(eq(users.email, TEST_EMAIL));
    await db.delete(rateLimits);
    await getPool().end();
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
    await expect(page.getByText("Foundation · M0")).toBeVisible();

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
