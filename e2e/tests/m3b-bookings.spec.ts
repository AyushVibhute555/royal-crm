import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { chromium, expect, test } from "@playwright/test";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/ayush/.gemini/antigravity/brain/008ea4eb-f332-4a01-bec2-f0fc2874fbf6/screenshots/m3b",
);

const BACKEND_DIR = path.resolve(__dirname, "../../backend");
const DB_NAME = new URL(process.env.DATABASE_URL!).pathname.replace(/^\/+/, "");

test.describe("M3b Bookings, Append-Only Payments, PDFs & RBAC", () => {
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

  test("Owner books a held plot end-to-end, sees exact schedule & PDF, records payment, opens Kanban booking wizard, and captures role + PDF screenshots", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 1. /bookings KPI strip & table
    await page.goto("/bookings");
    await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible();
    await expect(page.getByText(/RIR-2026-/).first()).toBeVisible();
    await expect(page.getByText(/Total Booked Value/i)).toBeVisible();
    await expect(page.getByText(/Overdue \(\d+ bookings\)/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-owner-bookings-list.png"),
      fullPage: true,
    });

    // 2. Owner books a held plot via Plot Board -> Booking Wizard
    await page.goto("/inventory");
    await page.getByRole("link", { name: "Open plot board" }).first().click();
    const grid = page.getByRole("grid", {
      name: "Master plan interactive plot board",
    });
    await expect(grid).toBeVisible();

    const heldPlotCell = grid.locator('[aria-label*="status On hold"]').first();
    await heldPlotCell.click();
    await expect(
      page.getByRole("button", { name: /Convert hold to booking/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Convert hold to booking/i }).click();

    await expect(
      page.getByText(/Create Booking — Step 1 of 4/i),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next: Pricing" }).click();

    await expect(
      page.getByText(/Create Booking — Step 2 of 4/i),
    ).toBeVisible();
    await page
      .getByLabel("Token payment reference")
      .fill("UTR-E2E-HERO-9001");
    await page.getByRole("button", { name: "Next: Schedule" }).click();

    await expect(
      page.getByText(/Create Booking — Step 3 of 4/i),
    ).toBeVisible();
    await expect(page.getByText(/Editable templates/i)).toBeVisible();
    await expect(page.getByText(/Schedule total:/i)).toBeVisible();
    await page.getByRole("button", { name: "Review Booking" }).click();

    await expect(
      page.getByText(/Create Booking — Step 4 of 4/i),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm Booking" }).click();

    await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]+$/);
    const createdBookingId = page.url().split("/").pop()!;
    await expect(
      page.getByText(/Installment Schedule/i),
    ).toBeVisible();
    await expect(page.getByText("UTR-E2E-HERO-9001")).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-owner-booking-detail.png"),
      fullPage: true,
    });

    // Verify Booking Acknowledgement PDF endpoint returns application/pdf + %PDF
    const ackRes = await page.request.get(
      `/api/documents/bookings/${createdBookingId}/acknowledgement`,
    );
    expect(ackRes.status()).toBe(200);
    expect(ackRes.headers()["content-type"]).toBe("application/pdf");
    const ackBytes = await ackRes.body();
    expect(ackBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    // 3. Kanban Booked transition opens Booking Wizard (and Cancel leaves stage untouched)
    await page.goto("/pipeline");
    const negotiationHeading = page.getByText("Negotiation").first();
    await expect(negotiationHeading).toBeVisible();
    const moveBtn = page
      .getByRole("button", { name: /Move to\.\.\./i })
      .first();
    await moveBtn.click();
    await page.getByRole("menuitem", { name: "Booked", exact: true }).click();
    await expect(
      page.getByText(/Create Booking — Step 1 of 4/i),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-manager-kanban-booking-wizard.png"),
    });
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByText(/Create Booking — Step 1 of 4/i),
    ).toHaveCount(0);

    // 4. Render Booking Acknowledgement PDF visually in full Chrome PDF viewer & screenshot
    const ownerCookies = await page.context().cookies();
    const chromeBrowser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      const pdfCtx = await chromeBrowser.newContext({
        viewport: { width: 1280, height: 1000 },
      });
      await pdfCtx.addCookies(ownerCookies);
      const pdfPage = await pdfCtx.newPage();
      await pdfPage.goto(
        `http://localhost:3000/api/documents/bookings/${createdBookingId}/acknowledgement`,
        { waitUntil: "load" },
      );
      await pdfPage.waitForTimeout(1500);
      await pdfPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "06-pdf-booking-acknowledgement.png"),
      });
      await pdfCtx.close();
    } finally {
      await chromeBrowser.close();
    }

    // 5. Marketing is blocked from /bookings (sign out first so /login does not redirect to /dashboard)
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole("button", { name: /Marketing/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/bookings");
    await expect(page.getByText("Access restricted")).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-marketing-bookings-restricted.png"),
      fullPage: true,
    });
  });

  test("Agent sees read-only own bookings, generates Cost Sheet PDF for own lead, is blocked from booking, and renders Sample Brochure + Cost Sheet PDFs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto("/login");
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Agent sees read-only /bookings
    await page.goto("/bookings");
    await expect(page.getByText(/Read-only view/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-agent-bookings-readonly.png"),
      fullPage: true,
    });

    // Agent is blocked from booking creation via API
    const leadsRes = await page.request.get("/api/leads?page=1&pageSize=10");
    const ownLead = (await leadsRes.json()).items[0] as {
      id: string;
      fullName: string;
      projectId: string | null;
    };
    expect(ownLead).toBeTruthy();

    const projectsRes = await page.request.get("/api/inventory/projects");
    const firstProj = ((await projectsRes.json()).items as { id: string; projectType: string }[]).find(
      (p) => p.projectType === "plotted_layout",
    )!;
    expect(firstProj).toBeTruthy();
    const boardRes = await page.request.get(
      `/api/inventory/projects/${firstProj.id}`,
    );
    const firstPlot = (await boardRes.json()).plots[0] as { id: string };

    const agentBookBlocked = await page.request.post("/api/bookings", {
      data: {
        assetType: "plot",
        assetId: firstPlot.id,
        leadId: ownLead.id,
        scheduleTemplate: "phased",
      },
    });
    expect(agentBookBlocked.status()).toBe(403);

    // Agent opens Own Lead Detail -> Generate Cost Sheet PDF & Preview
    await page.goto(`/leads/${ownLead.id}`);
    await page.getByRole("button", { name: "Cost sheet", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Generate Cost Sheet PDF" }),
    ).toBeVisible();

    await page.getByLabel("Project", { exact: true }).selectOption(firstProj.id);
    const unitSelect = page.getByLabel("Plot / Parcel");
    await expect
      .poll(() => unitSelect.locator("option").count())
      .toBeGreaterThan(1);
    const unitVal = await unitSelect.locator("option").nth(1).getAttribute("value");
    await unitSelect.selectOption(unitVal!);

    await page.getByRole("button", { name: "Add line" }).click();
    await page
      .getByPlaceholder("Charge label (e.g. Clubhouse Corpus)")
      .fill("Clubhouse Corpus");
    await page.getByPlaceholder("Amount ₹").fill("150000");

    await page.getByRole("button", { name: /Preview PDF/i }).click();
    await expect(
      page.getByTitle("Cost Sheet PDF Preview"),
    ).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07a-cost-sheet-dialog.png"),
      fullPage: true,
    });

    // Render Cost Sheet + Sample Project Brochure in full Chrome PDFium viewer & screenshot
    const costPdfRes = await page.request.post("/api/documents/cost-sheet", {
      data: {
        assetType: "plot",
        assetId: firstPlot.id,
        leadId: ownLead.id,
        areaUnit: "sqft",
        otherCharges: [{ label: "Clubhouse Corpus", amountInr: 150000 }],
      },
    });
    expect(costPdfRes.status()).toBe(200);
    const costPdfBytes = await costPdfRes.body();

    const agentCookies = await page.context().cookies();
    const chromeBrowser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      const pdfCtx = await chromeBrowser.newContext({
        viewport: { width: 1280, height: 1000 },
      });
      await pdfCtx.addCookies(agentCookies);

      const costPage = await pdfCtx.newPage();
      await costPage.route("http://localhost:3000/__render-cost-sheet.pdf", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/pdf",
          body: costPdfBytes,
        });
      });
      await costPage.goto("http://localhost:3000/__render-cost-sheet.pdf", {
        waitUntil: "load",
      });
      await costPage.waitForTimeout(1500);
      await costPage.screenshot({
        path: path.join(SCREENSHOT_DIR, "07-pdf-cost-sheet.png"),
      });

      const brochurePage = await pdfCtx.newPage();
      await brochurePage.goto(
        `http://localhost:3000/api/documents/projects/${firstProj.id}/brochure`,
        { waitUntil: "load" },
      );
      await brochurePage.waitForTimeout(1500);
      await brochurePage.screenshot({
        path: path.join(SCREENSHOT_DIR, "08-pdf-project-brochure-sample.png"),
      });
      await pdfCtx.close();
    } finally {
      await chromeBrowser.close();
    }
  });
});
