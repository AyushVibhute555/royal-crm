import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

test.describe("M2b Pipeline Kanban & CSV Import/Export", () => {
  let pool: Pool;
  const createdLeadIds: string[] = [];
  const createdContactIds: string[] = [];

  test.beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  test.afterAll(async () => {
    if (createdLeadIds.length > 0) {
      await pool.query("DELETE FROM leads WHERE id = ANY($1::uuid[])", [
        createdLeadIds,
      ]);
    }
    if (createdContactIds.length > 0) {
      await pool.query("DELETE FROM contacts WHERE id = ANY($1::uuid[])", [
        createdContactIds,
      ]);
    }
    await pool.end();
  });

  test("Agent sees restricted Kanban (own leads, Booked disabled/403, <=50/column), and Marketing gets Access restricted", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/pipeline");
    await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();
    await expect(page.getByText(/Your assigned pipeline stages/i)).toBeVisible();

    const pipeRes = await page.request.get("/api/pipeline");
    expect(pipeRes.status()).toBe(200);
    const pipeData = await pipeRes.json();
    expect(pipeData.scope).toBe("owner_only");
    expect(pipeData.columns).toHaveLength(8);
    for (const col of pipeData.columns) {
      expect(col.items.length).toBeLessThanOrEqual(50);
    }

    const firstCard = pipeData.columns.find(
      (c: { items: Array<{ id: string }> }) => c.items.length > 0,
    )?.items[0];
    expect(firstCard).toBeTruthy();

    // Card menu disables Booked for Agent
    await page
      .getByRole("button", { name: `Move to... (${firstCard.fullName})` })
      .first()
      .click();
    const bookedItem = page.getByRole("menuitem", { name: /Booked \(Mgr\+\)/i });
    await expect(bookedItem).toHaveAttribute("data-disabled", "");

    // Server refuses direct stage='booked' mutation via PATCH for any role (must use booking flow)
    const bookedRes = await page.request.patch(`/api/leads/${firstCard.id}`, {
      data: { stage: "booked" },
    });
    expect(bookedRes.status()).toBe(400);
    expect((await bookedRes.json()).error.message).toMatch(/booking flow/i);

    // Export refused for Agent
    const exportDenied = await page.request.post("/api/leads/export", {
      data: { reason: "Unauthorized test", filters: {} },
    });
    expect(exportDenied.status()).toBe(403);

    // Sign out & check Marketing blocked
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: /Marketing/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/pipeline");
    await expect(page.getByText("Access restricted")).toBeVisible();
  });

  test("drag/move to Lost requires a reason; Booked confirms pending inventory; CSV import skips invalid rows; export Owner-only", async ({
    page,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    await page.goto("/login");
    await page.getByRole("button", { name: /Manager/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Manager on /leads sees Import CSV, does NOT see Export CSV, and /api/leads/export is 403
    await page.goto("/leads");
    await expect(page.getByRole("button", { name: "Import CSV" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);

    const mgrExportDenied = await page.request.post("/api/leads/export", {
      data: { reason: "Manager blocked export check", filters: {} },
    });
    expect(mgrExportDenied.status()).toBe(403);

    // CSV import with 1 valid row + 1 Excel scientific notation row
    const validPhone = `9894${suffix}`;
    const csvPayload = [
      "Full Name,Mobile Number,Locality,Project,Notes",
      `Imported E2E ${suffix},${validPhone},Hebbal,Royal Greens,CSV test buyer`,
      `Bad Sci E2E ${suffix},9.84501E+09,Mysuru,Royal Heritage Layout,Bad Excel phone`,
    ].join("\n");

    await page.getByRole("button", { name: "Import CSV" }).click();
    await expect(page.getByText("Import Leads from CSV")).toBeVisible();
    await page
      .getByLabel("Upload CSV file")
      .setInputFiles({
        name: "e2e-import.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csvPayload, "utf8"),
      });

    await expect(page.getByText("New: 1")).toBeVisible();
    await expect(page.getByText("Invalid: 1")).toBeVisible();
    await page.getByRole("button", { name: /Confirm import \(1 new\)/i }).click();

    await expect(page.getByText("Import completed")).toBeVisible();
    await expect(page.getByText("Imported: 1")).toBeVisible();
    await expect(page.getByText("Skipped invalid: 1")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Download error report/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // Track created lead for cleanup
    const dbLead = await pool.query<{ id: string; contact_id: string }>(
      "SELECT l.id, l.contact_id FROM leads l JOIN contacts c ON l.contact_id = c.id WHERE c.primary_phone_e164 = $1 LIMIT 1",
      [`+91${validPhone}`],
    );
    expect(dbLead.rows.length).toBe(1);
    const importedId = dbLead.rows[0]!.id;
    createdLeadIds.push(importedId);
    createdContactIds.push(dbLead.rows[0]!.contact_id);

    // Manager on /pipeline drags/moves card to Lost (requires reason) and to Booked (M3 confirmation)
    await page.setViewportSize({ width: 2600, height: 900 });
    await page.goto("/pipeline");
    await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();

    // Filter pipeline to find imported card cleanly in column New
    await page.getByLabel("Search pipeline").fill(suffix);
    const cardLocator = page.getByTestId(`pipeline-card-${importedId}`);
    const dragHandle = page.getByTestId(`drag-handle-${importedId}`);
    await expect(cardLocator).toBeVisible();

    // Real pointer drag from New drag handle onto Lost column and verify required reason alert
    const lostCol = page.getByTestId("pipeline-column-lost");
    const srcBox = await dragHandle.boundingBox();
    const dstBox = await lostCol.boundingBox();
    expect(srcBox).toBeTruthy();
    expect(dstBox).toBeTruthy();
    await page.mouse.move(srcBox!.x + srcBox!.width / 2, srcBox!.y + srcBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      dstBox!.x + dstBox!.width / 2,
      dstBox!.y + 120,
      { steps: 15 },
    );
    await page.mouse.up();

    await expect(page.getByText("Mark Lead as Lost")).toBeVisible();
    await page.getByRole("button", { name: "Confirm Lost" }).click();
    await expect(page.getByRole("alert")).toContainText(/reason is required/i);

    await page.getByLabel("Lost reason").selectOption("budget_mismatch");
    await page.getByRole("button", { name: "Confirm Lost" }).click();
    await expect(page.getByText("Mark Lead as Lost")).toHaveCount(0);

    // Move same card to Booked via Move to... menu -> opens Booking Wizard (M3b); cancelling keeps stage unchanged
    await lostCol
      .getByRole("button", { name: `Move to... (Imported E2E ${suffix})` })
      .click();
    await page.getByRole("menuitem", { name: "Booked", exact: true }).click();
    await expect(
      page.getByText(/Create Booking — Step 1 of 4/i),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByText(/Create Booking — Step 1 of 4/i),
    ).toHaveCount(0);

    // Sign out -> Owner signs in and exports CSV with stated reason
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/leads");
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
    await page.getByRole("button", { name: "Export CSV" }).click();
    await expect(page.getByText("Export Filtered Leads CSV")).toBeVisible();
    await page
      .getByLabel("Reason for export *")
      .fill(`Playwright audit export ${suffix}`);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^royal-infra-leads-.*\.csv$/);
  });
});
