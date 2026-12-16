import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m5b",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M5b WhatsApp Cloud API, Phoneless BSUID Webhook & Brochure Share", () => {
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

  test("Owner verifies WhatsApp card, simulates phoneless BSUID webhook, requests phone number in Inbox, and shares Brochure on WhatsApp", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner signs in and opens /integrations
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/integrations");
    const waCard = page.getByTestId("integration-card-whatsapp_cloud");
    await expect(waCard).toBeVisible({ timeout: 10_000 });
    await expect(
      waCard.getByText(/\/api\/webhooks\/whatsapp/).first(),
    ).toBeVisible();

    // Verify token status displays honestly (and reveals/hides cleanly if configured)
    const tokenEl = waCard.getByTestId("verify-token-whatsapp_cloud");
    await expect(tokenEl).toBeVisible({ timeout: 10_000 });
    const maskedBefore = (await tokenEl.textContent())?.trim() ?? "";
    if (maskedBefore !== "Not configured") {
      await waCard.getByRole("button", { name: /Reveal/i }).click();
      await expect(tokenEl).not.toHaveText(maskedBefore);
      await waCard.getByRole("button", { name: /Hide/i }).click();
    }

    // 2. Simulate phoneless BSUID inbound webhook via real HTTP webhook path
    await page.getByTestId("simulate-whatsapp-webhook-btn").click();
    await expect(
      page.getByText(/WhatsApp Cloud webhook processed/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    // Switch to Webhook Events Log tab & filter whatsapp_cloud
    await page.getByRole("tab", { name: /Webhook Events Log/i }).click();
    await page.getByLabel("Filter by provider").selectOption("whatsapp_cloud");
    await expect(page.getByText(/whatsapp_cloud/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-integrations-whatsapp-events.png"),
      fullPage: true,
    });

    // 3. Open /inbox and verify phoneless BSUID thread + Request phone number quick action
    await page.goto("/inbox");
    const bsuidConvBtn = page
      .getByTestId("inbox-list-pane")
      .locator("ul li button", { hasText: "Nandini Kulkarni" })
      .first();
    await expect(bsuidConvBtn).toBeVisible({ timeout: 10_000 });
    await bsuidConvBtn.click();

    await expect(page.getByTestId("bsuid-no-phone-badge")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("request-phone-btn").click();
    await expect(
      page.getByText(/Could you please share your preferred phone number/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-inbox-bsuid-request-phone.png"),
      fullPage: true,
    });

    // 4. Share Brochure on WhatsApp from a consented lead
    // Pick the first lead via API/Leads UI (or share from Nandini Kulkarni who just granted enquiry_contact via inbound WA!)
    await page.getByTestId("inbox-context-panel").getByRole("link", { name: /Full Lead/i }).click();
    await expect(page.getByTestId("lead-share-wa-btn")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("lead-share-wa-btn").click();
    await expect(page.getByTestId("confirm-share-brochure-wa-btn")).toBeVisible();
    await page.getByTestId("confirm-share-brochure-wa-btn").click();

    await expect(
      page.getByText(/Brochure template dispatched/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    // Open lead Conversation tab and confirm Brochure template + RERA footer appear
    await page.getByRole("tab", { name: /Conversation/i }).click();
    await expect(
      page.getByText(/sharing the official brochure, dimensions/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-owner-brochure-share-whatsapp.png"),
      fullPage: true,
    });

    // 5. Inventory project board shows working "Share on WhatsApp" button on Plot detail panel
    await page.goto("/inventory");
    const firstProjectLink = page.locator('a[href^="/inventory/"]').first();
    await expect(firstProjectLink).toBeVisible({ timeout: 10_000 });
    await firstProjectLink.click();

    await expect(page.getByTestId("plot-share-wa-btn")).toBeVisible({
      timeout: 10_000,
    });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-inventory-share-whatsapp.png"),
      fullPage: true,
    });
  });
});
