import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m4b",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M4b Webhooks, Simulators, Integrations Hub, Replay & CAPI Log", () => {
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

  test("Owner explores hub, reveals token, simulates Meta & LinkedIn leads (live banner + attribution), replays failed event, checks CAPI log, and enforces Marketing & Agent permissions", async ({
    browser,
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 920 });

    // 1. Owner logs in -> opens /leads in a parallel tab (to observe 5s live banner)
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const leadsTab = await page.context().newPage();
    await leadsTab.setViewportSize({ width: 1440, height: 920 });
    await leadsTab.goto("/leads");
    await expect(leadsTab.getByRole("heading", { name: /Leads/i })).toBeVisible();

    // 2. Owner opens /integrations, inspects 7 cards, localhost warning, and reveals Meta verify token
    await page.goto("/integrations");
    await expect(
      page.getByRole("heading", { name: /Integrations Hub/i }),
    ).toBeVisible();
    await expect(page.getByTestId("localhost-webhook-warning")).toBeVisible();

    for (const key of [
      "whatsapp_cloud",
      "meta_leads",
      "instagram_messenger",
      "linkedin_leads",
      "website_landing_pages",
      "meta_capi",
      "ad_spend_sync",
    ]) {
      await expect(page.getByTestId(`integration-card-${key}`)).toBeVisible();
    }

    const metaCard = page.getByTestId("integration-card-meta_leads");
    await metaCard.getByRole("button", { name: /^Reveal$/i }).click();
    await expect(
      page.getByTestId("verify-token-meta_leads"),
    ).not.toContainText("****");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-integrations-hub.png"),
      fullPage: true,
    });

    // 3. Simulate Meta Lead Ad & LinkedIn Lead Gen via Owner simulators -> triggers live banner on /leads
    await leadsTab.waitForTimeout(1200);
    await page
      .getByRole("button", { name: /Simulate Meta lead \(Simulated\)/i })
      .click();
    await expect(
      page.getByText(/Meta lead injected via signed webhook/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    await page
      .getByRole("button", { name: /Simulate LinkedIn lead \(Simulated\)/i })
      .click();
    await expect(
      page.getByText(/LinkedIn lead injected via signed webhook/i).first(),
    ).toBeVisible({ timeout: 10_000 });

    const refreshBtn = leadsTab.getByRole("button", { name: /Refresh list/i });
    await expect(refreshBtn).toBeVisible({ timeout: 12_000 });
    await refreshBtn.click();

    await leadsTab.getByRole("button", { name: /^Unassigned$/i }).click();
    await expect(
      leadsTab.locator("tbody tr").first(),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      leadsTab.locator("tbody").getByText("Meta Ads").first(),
    ).toBeVisible();
    await expect(
      leadsTab.locator("tbody").getByText("LinkedIn").first(),
    ).toBeVisible();
    // Open the newest unassigned simulated lead drawer via its name button to verify attribution + tag
    await leadsTab.locator("tbody tr").first().getByRole("button").first().click();
    await expect(
      leadsTab.getByText(/Meta Lead Ad \(Simulated\)|LinkedIn Lead Gen Form \(Simulated\)/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await leadsTab.screenshot({
      path: path.join(
        SCREENSHOT_DIR,
        "02-owner-simulated-leads-and-attribution.png",
      ),
      fullPage: true,
    });
    await leadsTab.close();

    // 4. Open Webhook Events Log tab -> inspect masked payload modal -> replay failed seeded event 9988776655443321
    await page.getByRole("tab", { name: /Webhook Events Log/i }).click();
    const failedRow = page.getByTestId(
      "integration-event-row-9988776655443321",
    );
    await expect(failedRow).toBeVisible({ timeout: 10_000 });
    await failedRow.getByRole("button", { name: /Payload/i }).click();
    await expect(
      page.getByRole("heading", { name: /Masked Webhook Payload/i }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await failedRow.getByRole("button", { name: /Replay/i }).click();
    await expect(failedRow.getByText(/Processed/i)).toBeVisible({
      timeout: 10_000,
    });
    const leadsBeforeSecondReplay = await page.evaluate(async () => {
      const r = await fetch("/api/leads?page=1&pageSize=1");
      const j = (await r.json()) as { total: number };
      return j.total;
    });
    await failedRow.getByRole("button", { name: /Replay/i }).click();
    await expect(
      page.getByText(/already processed/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    const leadsAfterSecondReplay = await page.evaluate(async () => {
      const r = await fetch("/api/leads?page=1&pageSize=1");
      const j = (await r.json()) as { total: number };
      return j.total;
    });
    expect(leadsAfterSecondReplay).toBe(leadsBeforeSecondReplay);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-owner-webhook-events-replay.png"),
      fullPage: true,
    });

    // 5. Open Conversions API (Simulated) tab -> inspect hashed payload + save mapping
    await page.getByRole("tab", { name: /Conversions API/i }).click();
    await expect(
      page.getByText(/Simulated Conversions API:/i),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Hashed Payload/i })
      .first()
      .click();
    await expect(page.getByTestId("capi-hashed-payload-json")).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-owner-capi-hashed-payload.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close dialog" }).click();
    await expect(page.getByTestId("capi-hashed-payload-json")).toHaveCount(0);

    await page.getByLabel(/Qualified Stage/i).fill("Lead_Qualified_V2");
    await page.getByRole("button", { name: /Save Mapping/i }).click();
    await expect(
      page.getByText(/Conversions API stage mapping updated/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel(/Qualified Stage/i)).toHaveValue(
      "Lead_Qualified_V2",
    );

    // 6. Marketing logs in -> sees status + event counts only (no simulators, no raw payloads, no Replay buttons)
    const mktCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const mktPage = await mktCtx.newPage();
    await mktPage.goto("/login");
    await mktPage.getByRole("button", { name: /Marketing/i }).click();
    await expect(mktPage).toHaveURL(/\/dashboard/);

    await mktPage.goto("/integrations");
    await expect(
      mktPage.getByRole("heading", { name: /Integrations Hub/i }),
    ).toBeVisible();
    await expect(
      mktPage.getByTestId("demo-simulators-bar"),
    ).toHaveCount(0);

    await mktPage.getByRole("tab", { name: /Webhook Events Log/i }).click();
    await expect(
      mktPage.getByTestId("marketing-events-redacted-notice"),
    ).toBeVisible();
    await expect(
      mktPage.getByRole("button", { name: /^Replay$/i }),
    ).toHaveCount(0);
    await mktPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-marketing-integrations-counts-only.png"),
      fullPage: true,
    });
    await mktCtx.close();

    // 7. Agent logs in -> /integrations shows Access restricted
    const agentCtx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
    });
    const agentPage = await agentCtx.newPage();
    await agentPage.goto("/login");
    await agentPage.getByRole("button", { name: /Agent/i }).click();
    await expect(agentPage).toHaveURL(/\/dashboard/);

    await agentPage.goto("/integrations");
    await expect(
      agentPage.getByText(/Access restricted/i).first(),
    ).toBeVisible();
    await agentPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-agent-integrations-restricted.png"),
      fullPage: true,
    });
    await agentCtx.close();
  });
});
