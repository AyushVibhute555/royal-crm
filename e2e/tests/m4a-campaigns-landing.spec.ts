import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m4a",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M4a Campaigns, Landing Pages, Public Lead Capture & RBAC", () => {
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

  test("Owner creates campaign & landing page, publishes, visitor submits on 375px mobile (EN + KN), live banner appears in /leads, and roles are enforced", async ({
    browser,
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner logs in & creates campaign + publishes landing page
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/campaigns");
    await expect(
      page.getByRole("heading", { name: /Campaigns & Attribution/i }),
    ).toBeVisible();
    await expect(page.getByText(/Total Ad Spend/i)).toBeVisible({
      timeout: 10_000,
    });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-campaigns.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /New Campaign/i }).click();
    await page
      .getByPlaceholder(/Meta Plots Launch/i)
      .fill("E2E Airport Plots Push");
    await page
      .getByPlaceholder(/meta-east-launch-2026/i)
      .fill("e2e-airport-push");
    await page.getByRole("button", { name: /Create campaign/i }).click();
    await expect(
      page.getByRole("cell", { name: "e2e-airport-push" }),
    ).toBeVisible();

    await page.goto("/landing-pages");
    await expect(
      page.getByRole("heading", { name: /Landing Pages & Lead Capture/i }),
    ).toBeVisible();

    // Open QR dialog on a seeded published page & verify localhost warning + utm_source=qr
    await page.getByRole("button", { name: /^QR$/i }).first().click();
    await expect(page.getByText(/utm_source=qr/i).first()).toBeVisible();
    await expect(page.getByText(/Localhost warning/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-landing-qr-modal.png"),
    });
    await page.getByRole("button", { name: /Close dialog/i }).click();

    // Create draft landing page & publish
    await page.getByRole("button", { name: /New Landing Page/i }).click();
    await page
      .getByPlaceholder(/Royal Greens Phase 2/i)
      .fill("E2E Devanahalli Plots Live");
    await page.getByPlaceholder("royal-greens-phase2").fill("e2e-devanahalli-live");
    await page.getByRole("button", { name: /Create Draft/i }).click();
    await expect(page.getByText(/Live Draft Preview/i)).toBeVisible();

    await page.getByRole("button", { name: /^Publish$/i }).click();
    await page.getByRole("button", { name: /Confirm Publish/i }).click();
    await expect(page.getByRole("link", { name: /Open Live/i })).toBeVisible();

    // Open /leads on Owner tab BEFORE visitor submits so 5s polling catches live banner
    await page.goto("/leads");
    await expect(page.getByRole("heading", { name: "Leads" })).toBeVisible();

    // 2. Fresh unauthenticated browser context at 375px mobile width visits public /lp/[slug]
    const publicCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const publicPage = await publicCtx.newPage();

    await publicPage.goto(
      "/lp/e2e-devanahalli-live?utm_source=meta&utm_medium=paid_social&utm_campaign=e2e-airport-push&utm_content=hero_mob",
    );
    await expect(
      publicPage.getByRole("heading", {
        name: /Clear-Title Gated Plots with Ready Infrastructure/i,
      }),
    ).toBeVisible();
    await expect(
      publicPage.getByRole("link", { name: /WhatsApp Desk/i }),
    ).toBeVisible();
    await publicPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-public-lp-375px-en.png"),
      fullPage: true,
    });

    // Toggle Kannada & capture 375px screenshot
    await publicPage.getByRole("button", { name: "ಕನ್ನಡ" }).click();
    await expect(
      publicPage.getByRole("heading", {
        name: /ಸಿದ್ಧ ಮೂಲಸೌಕರ್ಯದೊಂದಿಗೆ ಸ್ಪಷ್ಟ ಹಕ್ಕುಪತ್ರ ನಿವೇಶನಗಳು/,
      }),
    ).toBeVisible();
    await publicPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-public-lp-375px-kn.png"),
      fullPage: true,
    });

    // STEP 0(d): Simulate expired form token on first submit attempt -> verify silent token refresh & retry succeeds
    let failedOnce = false;
    await publicPage.route(
      "**/api/public/landing-pages/e2e-devanahalli-live/submit",
      async (route) => {
        if (!failedOnce) {
          failedOnce = true;
          await route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({
              error: {
                code: "FORM_TOKEN_EXPIRED",
                message: "Form session expired. Refreshing token.",
              },
            }),
          });
          return;
        }
        await route.continue();
      },
    );

    // Switch back to EN & submit enquiry after ensuring >=2s min token window
    await publicPage.getByRole("button", { name: "English" }).click();
    await publicPage.waitForTimeout(2100);

    await publicPage.getByLabel(/Full Name/i).fill("Srinivasulu Reddy");
    await publicPage.getByLabel(/Mobile Number/i).fill("9845112299");
    await publicPage
      .getByRole("textbox", { name: /Email/i })
      .fill("srinivasulu@example.invalid");
    await publicPage.getByLabel(/I authorise/i).check();
    await publicPage.getByRole("button", { name: /Submit Enquiry/i }).click();

    await expect(publicPage).toHaveURL(/\/lp\/e2e-devanahalli-live\/thanks/, {
      timeout: 15_000,
    });
    expect(failedOnce).toBe(true);
    await expect(
      publicPage.getByRole("heading", { name: /Thank you for your enquiry/i }),
    ).toBeVisible();
    await publicPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-public-lp-thanks.png"),
      fullPage: true,
    });
    await publicCtx.close();

    // 3. Back on Owner /leads tab: live banner appears within ~6s, click refresh, filter Unassigned, inspect attribution
    const refreshBtn = page.getByRole("button", { name: /Refresh list/i });
    await expect(refreshBtn).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-owner-leads-live-banner.png"),
    });
    await refreshBtn.click();

    await page.getByRole("button", { name: /^Unassigned$/i }).click();
    await expect(page.getByText("Srinivasulu Reddy").first()).toBeVisible();
    await page.getByText("Srinivasulu Reddy").first().click();
    await expect(page.getByText(/e2e-airport-push/).first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-owner-lead-attribution.png"),
    });

    // 4. Verify Manager, Marketing & Agent permissions + screenshots
    const managerCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const managerPage = await managerCtx.newPage();
    await managerPage.goto("/login");
    await managerPage.getByRole("button", { name: /Manager/i }).click();
    await expect(managerPage).toHaveURL(/\/dashboard/);
    await managerPage.goto("/campaigns");
    await expect(
      managerPage.getByRole("heading", { name: /Campaigns & Attribution/i }),
    ).toBeVisible();
    await managerPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-manager-campaigns.png"),
      fullPage: true,
    });
    await managerCtx.close();

    const mktCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const mktPage = await mktCtx.newPage();
    await mktPage.goto("/login");
    await mktPage.getByRole("button", { name: /Marketing/i }).click();
    await expect(mktPage).toHaveURL(/\/dashboard/);
    await mktPage.goto("/landing-pages");
    await expect(
      mktPage.getByRole("heading", { name: /Landing Pages & Lead Capture/i }),
    ).toBeVisible();
    await mktPage.getByRole("button", { name: /^Edit$/i }).first().click();
    await expect(mktPage.getByText(/Live Draft Preview/i)).toBeVisible();
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "09-marketing-landing-editor.png"),
      fullPage: true,
    });
    await mktPage.goto("/leads");
    await expect(mktPage.getByText(/Access restricted/i).first()).toBeVisible();
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "10-marketing-leads-restricted.png"),
      fullPage: true,
    });
    await mktCtx.close();

    const agentCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const agentPage = await agentCtx.newPage();
    await agentPage.goto("/login");
    await agentPage.getByRole("button", { name: /Agent/i }).click();
    await expect(agentPage).toHaveURL(/\/dashboard/);
    await agentPage.goto("/campaigns");
    await expect(agentPage.getByText(/Access restricted/i).first()).toBeVisible();
    await agentPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "11-agent-campaigns-restricted.png"),
      fullPage: true,
    });
    await agentCtx.close();
  });
});
