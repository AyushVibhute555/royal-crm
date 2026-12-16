import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m6",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M6 Automations, Scheduler Tick, Notifications Bell & Role Restrictions", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    execSync(`npm run db:seed:reset -- --confirm=${DB_NAME}`, {
      cwd: BACKEND_DIR,
      stdio: "inherit",
    });
  });

  test.afterAll(() => {
    execSync(`npm run db:seed:reset -- --confirm=${DB_NAME}`, {
      cwd: BACKEND_DIR,
      stdio: "inherit",
    });
  });

  test("Owner manages automation rules, dry-runs a rule, views execution trace, triggers scheduler tick, checks Topbar Bell; Agent & Marketing restricted", async ({
    browser,
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner navigates to /automations and verifies seeded rules + SLA banner
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/automations");
    await expect(
      page.getByRole("heading", { name: /Automations & Scheduler/i }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Instant Welcome (EN / KN)")).toBeVisible();
    await expect(
      page.getByText("Rule-Based Keyword Intent Tagger"),
    ).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-automations-rules.png"),
      fullPage: true,
    });

    // 2. Test on a lead (Dry Run) on Rule-Based Keyword Intent Tagger
    const intentCard = page
      .locator('[data-testid^="automation-rule-card-"]', {
        hasText: "Rule-Based Keyword Intent Tagger",
      })
      .first();
    await intentCard.getByRole("button", { name: /Test on a lead/i }).click();

    await page
      .getByLabel("Sample Customer Message")
      .fill("Can you share East corner plot price and NRI bank loan options?");
    await page.getByTestId("execute-dry-run-btn").click();
    await expect(page.getByTestId("dry-run-result-panel")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Would Trigger")).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-automations-dry-run.png"),
      fullPage: true,
    });

    // Close dry-run dialog and view Execution Log tab
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /Execution Log/i }).click();
    await expect(page.getByText(/Recent|Execution Log/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /Trace/i }).first().click();
    await expect(page.getByText(/Decisions & Steps/i)).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press("Escape");

    // 3. Open Demo Control scheduler panel, run tick, and verify Notifications Bell
    await page.goto("/demo-control");
    await expect(
      page.getByTestId("demo-control-run-tick-btn"),
    ).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("demo-control-run-tick-btn").click();
    await expect(page.getByText(/Tick ran/i).first()).toBeVisible({
      timeout: 10_000,
    });

    await page.getByTestId("notifications-bell-btn").click();
    await expect(
      page.getByText(/Untouched lead SLA alert/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-owner-notifications-bell.png"),
      fullPage: true,
    });

    // 4. Verify Agent & Marketing get Access Restricted on /automations
    const agentContext = await browser.newContext();
    const agentPage = await agentContext.newPage();
    await agentPage.setViewportSize({ width: 1280, height: 800 });
    await agentPage.goto("/login");
    await agentPage.getByRole("button", { name: /Agent/i }).click();
    await expect(agentPage).toHaveURL(/\/dashboard/);
    await agentPage.goto("/automations");
    await expect(agentPage.getByText(/Access restricted/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await agentPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-agent-automations-restricted.png"),
    });
    await agentContext.close();

    const mktContext = await browser.newContext();
    const mktPage = await mktContext.newPage();
    await mktPage.setViewportSize({ width: 1280, height: 800 });
    await mktPage.goto("/login");
    await mktPage.getByRole("button", { name: /Marketing/i }).click();
    await expect(mktPage).toHaveURL(/\/dashboard/);
    await mktPage.goto("/automations");
    await expect(mktPage.getByText(/Access restricted/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-marketing-automations-restricted.png"),
    });
    await mktContext.close();
  });
});
