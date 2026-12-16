import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

test.describe("M3a Inventory Core, Plot Board, Keyboard Navigation & Holds", () => {
  let pool: Pool;

  test.beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test("Owner holds a plot on the board via keyboard/click, verifies hold + countdown, and releases; Marketing sees summary only", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/inventory");
    await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
    await expect(page.getByText("PRM/KA/RERA/DEMO/0001")).toBeVisible();
    await expect(
      page.getByText(/Not applicable \(as declared by company\)/i),
    ).toBeVisible();

    // Open Royal Heritage Layout (220 plots) to test 220-plot board + keyboard nav
    await page.getByRole("link", { name: "Open plot board" }).nth(1).click();
    await expect(page).toHaveURL(/\/inventory\/.+/);

    const grid = page.getByRole("grid", {
      name: "Master plan interactive plot board",
    });
    await expect(grid).toBeVisible();

    // Keyboard-only navigation across plot cells: focus first cell, ArrowRight + ArrowDown + Enter selects without clicking
    const plotNodes = grid.locator('[role="button"]');
    const firstPlotLabel = await plotNodes.nth(0).getAttribute("aria-label");
    const secondPlotLabel = await plotNodes.nth(1).getAttribute("aria-label");
    expect(firstPlotLabel).toBeTruthy();
    expect(secondPlotLabel).toBeTruthy();
    const secondPlotNumber = secondPlotLabel!.match(/Plot ([^,]+),/)![1]!;

    await plotNodes.nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: `Plot ${secondPlotNumber}` }),
    ).toBeVisible();
    await expect(plotNodes.nth(1)).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const downHeading = await page
      .locator("h3")
      .filter({ hasText: /^Plot / })
      .first()
      .textContent();
    expect(downHeading).toBeTruthy();
    expect(downHeading).not.toBe(`Plot ${secondPlotNumber}`);

    // Click first Available plot on the unfiltered board, place hold, verify Held, then release
    const availCell = grid.locator('[aria-label*="status Available"]').first();
    const availLabel = await availCell.getAttribute("aria-label");
    const availNumber = availLabel!.match(/Plot ([^,]+),/)![1]!;
    await availCell.click();
    await expect(
      page.getByRole("heading", { name: `Plot ${availNumber}` }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Place Hold \(48h\)/i }).click();
    await expect(page.getByText(`Place Hold — Plot ${availNumber}`)).toBeVisible();
    // Pick first option after placeholder
    const select = page.getByLabel("Select lead for hold");
    const optionVal = await select.locator("option").nth(1).getAttribute("value");
    expect(optionVal).toBeTruthy();
    await select.selectOption(optionVal!);
    await page.getByRole("button", { name: /Confirm Hold/i }).click();

    await expect(page.getByText(/Held for/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Release hold/i }),
    ).toBeVisible();

    // Release hold and verify Available returns cleanly
    await page.getByRole("button", { name: /Release hold/i }).click();
    await expect(
      page.getByText(`Release Hold — Plot ${availNumber}`),
    ).toBeVisible();
    await page.getByRole("button", { name: /Confirm release/i }).click();
    await expect(
      page.getByRole("button", { name: /Place Hold \(48h\)/i }),
    ).toBeVisible();

    // Marketing sees summary only on /inventory and Access restricted on board route
    const currentUrl = page.url();
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: /Marketing/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/inventory");
    await expect(page.getByText("Summary only").first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Open plot board" }),
    ).toHaveCount(0);

    await page.goto(currentUrl);
    await expect(page.getByText("Access restricted")).toBeVisible();
  });

  test("Agent holds plot for own lead, sees hold in Lead Detail Plots section, and is refused for foreign lead", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Get Agent's first active eligible lead
    const ownLeadsRes = await page.request.get("/api/leads?page=1&pageSize=20");
    const ownLead = ownLeadsRes
      .json()
      .then((d) =>
        d.items.find(
          (l: { stage: string }) => l.stage !== "lost" && l.stage !== "booked",
        ),
      );
    const resolvedOwnLead = await ownLead;
    expect(resolvedOwnLead).toBeTruthy();

    // Ensure clean hold slot & find a foreign lead ID via SQL to test 403 refusal
    const foreignDb = await pool.query<{ id: string }>(
      "SELECT id FROM leads WHERE owner_id <> $1 AND stage NOT IN ('lost', 'booked') LIMIT 1",
      [resolvedOwnLead.ownerId],
    );
    const foreignLeadId = foreignDb.rows[0]!.id;

    await page.goto("/inventory");
    await page.getByRole("link", { name: "Open plot board" }).first().click();

    const grid = page.getByRole("grid", {
      name: "Master plan interactive plot board",
    });
    const firstAvail = grid.locator('[aria-label*="status Available"]').first();
    const plotNum = (await firstAvail.getAttribute("aria-label"))!.match(
      /Plot ([^,]+),/,
    )![1]!;
    const testId = await firstAvail.getAttribute("data-testid");
    expect(testId).toBe(`plot-node-${plotNum}`);
    await firstAvail.click();

    // Agent trying via API to hold this plot for someone else's lead is refused with 403
    const plotDb = await pool.query<{ id: string }>(
      "SELECT id FROM plots WHERE plot_number = $1 LIMIT 1",
      [plotNum],
    );
    const plotId = plotDb.rows[0]!.id;
    const forbiddenHold = await page.request.post("/api/inventory/holds", {
      data: { assetType: "plot", assetId: plotId, leadId: foreignLeadId },
    });
    expect(forbiddenHold.status()).toBe(403);

    // Place valid hold on UI for own lead, and confirm foreign lead is absent from hold picker
    await page.getByRole("button", { name: /Place Hold \(48h\)/i }).click();
    const holdLeadSelect = page.getByLabel("Select lead for hold");
    await expect(
      holdLeadSelect.locator(`option[value="${foreignLeadId}"]`),
    ).toHaveCount(0);
    await holdLeadSelect.selectOption(resolvedOwnLead.id);
    await page.getByRole("button", { name: /Confirm Hold/i }).click();
    await expect(
      page.getByRole("button", { name: /Release hold/i }),
    ).toBeVisible();

    // Verify hold appears on Lead Detail -> Plots section
    await page.goto(`/leads/${resolvedOwnLead.id}`);
    await expect(page.getByText(/active holds/i)).toBeVisible();
    await expect(page.getByText(`Plot ${plotNum}`).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Hold a plot/i })).toBeVisible();

    // Release hold cleanly so DB remains pristine
    await page.goto("/inventory");
    await page.getByRole("link", { name: "Open plot board" }).first().click();
    await page.getByTestId(`plot-node-${plotNum}`).click();
    await page.getByRole("button", { name: /Release hold/i }).click();
    await page.getByRole("button", { name: /Confirm release/i }).click();
    await expect(
      page.getByRole("button", { name: /Place Hold \(48h\)/i }),
    ).toBeVisible();
  });
});
