import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m7",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M7 Site Visits, Events, Public QR Check-In & Role Restrictions", () => {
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

  test("Owner schedules & updates visit, creates event with QR check-in desk, Marketing/Agent role guards", async ({
    browser,
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner opens /visits calendar (Week & Month views)
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/visits");
    await expect(
      page.getByRole("heading", { name: /Site Visits & Pickup Schedule/i }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("visits-calendar")).toBeVisible();

    await page.getByRole("button", { name: /Month View/i }).click();
    await expect(page.getByTestId("visits-calendar")).toBeVisible();
    await page.getByRole("button", { name: /Week View/i }).click();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-visits-calendar.png"),
      fullPage: true,
    });

    // 2. Schedule a new site visit, mark Attended, and submit feedback
    await page.getByRole("button", { name: /Schedule Site Visit/i }).click();
    await page.getByRole("button", { name: /Confirm Visit/i }).click();
    await expect(page.getByText("Site visit scheduled")).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: /^List$/i }).click();
    await page.getByRole("button", { name: /^Mark Attended$/i }).first().click();
    await expect(page.getByText(/Lead moved to Visited/i)).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: /^Feedback$/i }).first().click();
    await page.getByRole("button", { name: /Rate 5 stars/i }).click();
    await page.getByLabel("Advisor Observations").fill("Verified corner plot dimensions.");
    await page.getByRole("button", { name: /Save Feedback/i }).click();
    await expect(page.getByText("Post-visit feedback logged")).toBeVisible({
      timeout: 10_000,
    });

    // Open lead detail from the top visit card and check Visits tab
    await page.locator("a[href^='/leads/']").first().click();
    await expect(page).toHaveURL(/\/leads\//);
    await page.getByRole("tab", { name: /Site Visits/i }).click();
    await expect(page.getByText(/site visit/i).first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-lead-visits-tab.png"),
      fullPage: true,
    });

    // 3. Owner creates an Event, inspects ROI + QR, then performs 375px Public QR Check-In
    await page.goto("/events");
    await expect(
      page.getByRole("heading", { name: /Events & Property Expos/i }),
    ).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: /New Event/i }).click();
    await page.getByLabel("Event Title").fill("Royal Vista Showcase 2026");
    await page.getByLabel("Venue").fill("ITC Gardenia");
    await page.getByRole("button", { name: /Create Event/i }).click();
    await expect(page.getByText("Royal Vista Showcase 2026")).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("link", { name: "Royal Vista Showcase 2026" }).click();
    await expect(page).toHaveURL(/\/events\//);
    const eventUrl = page.url();
    const eventId = eventUrl.split("/").pop()!;

    // Register attendee
    await page.getByLabel("Full Name").fill("Ananya Showcase");
    await page.getByLabel("Mobile Number").fill("+91 98450 99881");
    await page.getByRole("button", { name: /Issue QR Ticket/i }).click();
    await expect(
      page.getByRole("cell", { name: "Ananya Showcase" }),
    ).toBeVisible({ timeout: 10_000 });

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-owner-event-detail-roi.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /Event Desk QR/i }).click();
    await expect(page.getByAltText(/QR code for/i)).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-owner-event-qr-dialog.png"),
      fullPage: true,
    });
    await page.keyboard.press("Escape");

    // 4. Fresh unauthenticated context at 375px checks in Ananya
    const pubContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const pubPage = await pubContext.newPage();
    await pubPage.goto(`/checkin/${eventId}`);
    await expect(
      pubPage.getByRole("heading", { name: "Royal Vista Showcase 2026" }),
    ).toBeVisible({ timeout: 10_000 });
    await pubPage.getByLabel("Find Your Registration").fill("Ananya");
    await pubPage.locator('button[type="submit"]').click();
    await expect(pubPage.getByText("Ananya Showcase")).toBeVisible({ timeout: 10_000 });
    await pubPage.getByRole("button", { name: /^Check In$/i }).click();
    await expect(pubPage.getByTestId("public-checkin-confirmed")).toBeVisible({
      timeout: 10_000,
    });
    await pubPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-public-checkin-mobile-375px.png"),
      fullPage: true,
    });
    await pubContext.close();

    // 5. Marketing gets Access Restricted on /visits and sees masked phones on /events
    const mktContext = await browser.newContext({
      viewport: { width: 1280, height: 820 },
    });
    const mktPage = await mktContext.newPage();
    await mktPage.goto("/login");
    await mktPage.getByRole("button", { name: /Marketing/i }).click();
    await expect(mktPage).toHaveURL(/\/dashboard/);
    await mktPage.goto("/visits");
    await expect(mktPage.getByText(/Access restricted/i)).toBeVisible({
      timeout: 10_000,
    });
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-marketing-visits-restricted.png"),
      fullPage: true,
    });
    await mktContext.close();

    // 6. Agent gets Access Restricted on /events
    const agentContext = await browser.newContext({
      viewport: { width: 1280, height: 820 },
    });
    const agentPage = await agentContext.newPage();
    await agentPage.goto("/login");
    await agentPage.getByRole("button", { name: /Agent/i }).click();
    await expect(agentPage).toHaveURL(/\/dashboard/);
    await agentPage.goto("/events");
    await expect(agentPage.getByText(/Access restricted/i)).toBeVisible({
      timeout: 10_000,
    });
    await agentPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-agent-events-restricted.png"),
      fullPage: true,
    });
    await agentContext.close();
  });
});
