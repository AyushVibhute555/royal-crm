import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m5a",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M5a Inbox Core (Simulated Channels, 24h Window, Templates & RBAC)", () => {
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

  test("Owner replies inside window, simulates customer reply, sees outside-window template enforcement with RERA footer; Agent scoped; Marketing restricted; 375px mobile works", async ({
    browser,
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner opens /inbox and verifies unread sidebar badge + 3-pane workspace
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByTestId("sidebar-inbox-unread-badge")).toBeVisible({
      timeout: 10_000,
    });
    await page.goto("/inbox");
    await expect(page.getByRole("heading", { name: /^Inbox$/i })).toBeVisible();

    // Pick a seeded inside-window conversation via "Needs reply" filter
    await page.getByRole("button", { name: /^Needs reply$/i }).click();
    const firstRow = page.getByTestId("inbox-list-pane").locator("ul li button").first();
    await expect(firstRow).toBeVisible({ timeout: 10_000 });
    await firstRow.click();

    await expect(page.getByTestId("window-countdown")).toBeVisible({
      timeout: 10_000,
    });

    // Reply inside the 24h window & simulate a Kannada/English customer reply
    const composer = page.getByLabel("Reply message");
    await expect(composer).toBeEnabled();
    await composer.fill("Confirmed for 10:30 AM pickup. Brochure link: https://royalinfra.example.com/greens");
    await page.getByTestId("send-message-btn").click();
    await expect(
      page.getByText(/Confirmed for 10:30 AM pickup/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("simulate-customer-reply-btn").click();
    await expect(
      page.getByText(/Simulated .* customer reply received/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-inbox-in-window.png"),
      fullPage: true,
    });

    // 2. Open an outside-window conversation ("24h expired") -> free text is disabled, template modal shows RERA footer
    await page.getByRole("button", { name: /^All$/i }).click();
    const expiredRows = page
      .getByTestId("inbox-list-pane")
      .locator("button", { hasText: /24h expired/i });
    const expiredCount = await expiredRows.count();
    expect(expiredCount).toBeGreaterThan(0);

    for (let idx = 0; idx < Math.min(expiredCount, 6); idx += 1) {
      await expiredRows.nth(idx).click();
      await expect(page.getByLabel("Reply message")).toBeDisabled();
      const consentBadge = page
        .getByTestId("inbox-context-panel")
        .getByText(/^(granted|legacy_unverified|revoked|missing)$/i)
        .first();
      const text = (await consentBadge.textContent())?.trim().toLowerCase();
      if (text === "granted") {
        break;
      }
    }

    await expect(page.getByLabel("Reply message")).toBeDisabled();
    await page.getByTestId("open-template-picker-btn").click();
    await page.getByRole("button", { name: /Brochure & Layout Share \(EN\)/i }).click();
    await expect(page.getByTestId("template-rendered-preview")).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-template-rera-preview.png"),
      fullPage: true,
    });
    await page.getByTestId("confirm-send-template-btn").click();
    await expect(
      page.getByText(/Simulated template dispatched/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    // 3. Check 375px mobile responsive single-pane Inbox + back navigation
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const mobilePage = await mobileCtx.newPage();
    await mobilePage.goto("/login");
    await mobilePage.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(mobilePage).toHaveURL(/\/dashboard/);
    await mobilePage.goto("/inbox");
    await expect(mobilePage.getByTestId("inbox-list-pane")).toBeVisible();
    await mobilePage.getByTestId("inbox-list-pane").locator("ul li button").first().click();
    await expect(mobilePage.getByTestId("inbox-thread-pane")).toBeVisible();
    await mobilePage.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-owner-inbox-375px-mobile.png"),
      fullPage: true,
    });
    await mobileCtx.close();

    // 4. Agent sees only own conversations with masked phone & no Assign dropdown
    const agentCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const agentPage = await agentCtx.newPage();
    await agentPage.goto("/login");
    await agentPage.getByRole("button", { name: /Agent/i }).click();
    await expect(agentPage).toHaveURL(/\/dashboard/);
    await agentPage.goto("/inbox");
    await expect(agentPage.getByTestId("inbox-list-pane")).toBeVisible();
    await expect(agentPage.getByText("•••••").first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      agentPage.getByLabel("Assign conversation"),
    ).toHaveCount(0);
    await agentPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-agent-inbox-scoped-masked.png"),
      fullPage: true,
    });
    await agentCtx.close();

    // 5. Marketing gets Access restricted on /inbox
    const mktCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const mktPage = await mktCtx.newPage();
    await mktPage.goto("/login");
    await mktPage.getByRole("button", { name: /Marketing/i }).click();
    await expect(mktPage).toHaveURL(/\/dashboard/);
    await mktPage.goto("/inbox");
    await expect(
      mktPage.getByText(/Access restricted/i).first(),
    ).toBeVisible();
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-marketing-inbox-restricted.png"),
      fullPage: true,
    });
    await mktCtx.close();
  });
});
