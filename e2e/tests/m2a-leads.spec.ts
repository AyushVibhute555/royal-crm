import path from "node:path";
import { config as loadEnv } from "dotenv";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";

loadEnv({ path: path.resolve(__dirname, "../../backend/.env") });

test.describe("M2a Leads Core: Scoping, Reveal Audit, Lost Reason, and Merge", () => {
  let pool: Pool;
  const createdContactIds: string[] = [];
  const createdLeadIds: string[] = [];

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

  test("agent sees only own leads, masked phone, and logged reveal; marketing is restricted", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/login");
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/leads");
    await expect(page.getByRole("heading", { name: "Leads" })).toBeVisible();
    await expect(
      page.getByText(/Showing leads assigned to you/i),
    ).toBeVisible();

    const listRes = await page.request.get("/api/leads?page=1&pageSize=10");
    expect(listRes.status()).toBe(200);
    const listData = await listRes.json();
    expect(listData.scope).toBe("owner_only");
    expect(listData.total).toBeGreaterThan(0);
    expect(listData.total).toBeLessThan(480);

    const firstLead = listData.items[0];
    expect(firstLead.contact.phone).toBeNull();
    expect(firstLead.contact.maskedPhone).toContain("•••••");

    // Open quick-view drawer and reveal contact
    await page.getByRole("button", { name: firstLead.fullName }).first().click();
    await expect(page.getByText("Lead quick-view")).toBeVisible();
    const revealBtn = page.getByRole("button", { name: /Reveal contact/i });
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();

    await expect(page.getByText(/Revealed • audit logged/i)).toBeVisible();

    // Confirm reveal written to audit_logs in PostgreSQL
    const auditRes = await pool.query<{ id: string }>(
      "SELECT id FROM audit_logs WHERE action = 'reveal' AND target_id = $1 ORDER BY created_at DESC LIMIT 1",
      [firstLead.id],
    );
    expect(auditRes.rows.length).toBe(1);

    // Close drawer and verify Marketing gets restricted
    await page.getByRole("button", { name: "Close navigation" }).click();
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: /Marketing/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/leads");
    await expect(page.getByText("Access restricted")).toBeVisible();

    const mktRes = await page.request.get("/api/leads");
    expect(mktRes.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
  });

  test("stage change to Lost requires a reason, and merging duplicates combines timelines", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/leads");
    await expect(page.getByRole("heading", { name: "Leads" })).toBeVisible();

    const uniqueSuffix = Date.now().toString().slice(-6);
    const fullName = `Vikram Shetty ${uniqueSuffix}`;
    const phoneA = `9880${uniqueSuffix}`;
    const phoneB = `9740${uniqueSuffix}`;

    // Create Lead A via UI dialog
    await page.getByRole("button", { name: "New lead", exact: true }).click();
    await page.getByLabel("Full name *").fill(fullName);
    await page.getByLabel("Mobile number (+91 default)").fill(phoneA);
    await page.getByLabel("Locality").fill("Sarjapur");
    await page.getByLabel("Initial advisor note").fill("Primary note E2E");
    await page.getByRole("button", { name: "Save lead" }).click();

    await expect(page.getByText("Lead quick-view")).toBeVisible();
    const fullLink = page.getByRole("link", { name: /Full page/i });
    const hrefA = await fullLink.getAttribute("href");
    const leadAId = hrefA!.split("/").pop()!;
    createdLeadIds.push(leadAId);

    // Grab contactId for cleanup
    const dbLeadA = await pool.query<{ contact_id: string }>(
      "SELECT contact_id FROM leads WHERE id = $1",
      [leadAId],
    );
    if (dbLeadA.rows[0]) createdContactIds.push(dbLeadA.rows[0].contact_id);

    // Stage change to Lost requires reason
    await page.getByLabel("Lead stage").selectOption("lost");
    await expect(page.getByText("Mark as Lost — reason required")).toBeVisible();
    await page.getByRole("button", { name: "Confirm Lost" }).click();
    await expect(page.getByRole("alert")).toContainText(
      /reason is required/i,
    );

    await page.getByLabel("Lost reason").selectOption("budget_mismatch");
    await page.getByRole("button", { name: "Confirm Lost" }).click();
    await expect(page.getByText(/Reason: budget mismatch/i)).toBeVisible();

    await page.getByRole("button", { name: "Close navigation" }).click();

    // Create fuzzy duplicate Lead B via UI dialog
    await page.getByRole("button", { name: "New lead", exact: true }).click();
    await page.getByLabel("Full name *").fill(fullName);
    await page.getByLabel("Mobile number (+91 default)").fill(phoneB);
    await page.getByLabel("Locality").fill("Sarjapur");
    await page
      .getByLabel("Initial advisor note")
      .fill("Secondary inquiry note combined");
    await page.getByRole("button", { name: "Save lead" }).click();

    await expect(page.getByText("Lead quick-view")).toBeVisible();
    const hrefB = await page
      .getByRole("link", { name: /Full page/i })
      .getAttribute("href");
    const leadBId = hrefB!.split("/").pop()!;
    createdLeadIds.push(leadBId);

    const dbLeadB = await pool.query<{ contact_id: string }>(
      "SELECT contact_id FROM leads WHERE id = $1",
      [leadBId],
    );
    if (dbLeadB.rows[0]) createdContactIds.push(dbLeadB.rows[0].contact_id);

    // Trigger merge from Lead B
    await page.getByRole("button", { name: /Duplicates \(1\)/i }).click();
    await expect(page.getByText("Merge Duplicate Lead")).toBeVisible();
    await page.getByRole("button", { name: "Confirm merge" }).click();
    await expect(page.getByText("Merge Duplicate Lead")).toHaveCount(0);

    // Confirm combined timeline contains Primary's note & merged event
    await page.getByRole("tab", { name: /Timeline/i }).click();
    await expect(page.getByText("Primary note E2E")).toBeVisible();
    await expect(page.getByText("Secondary inquiry note combined")).toBeVisible();
  });
});
