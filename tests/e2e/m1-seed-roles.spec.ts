import "dotenv/config";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";

test.describe("M1 Core Shell, Role Switcher, RBAC & Append-only Audit", () => {
  let pool: Pool;

  test.beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test("audit_logs blocks UPDATE and DELETE via database trigger", async () => {
    const res = await pool.query<{ id: string }>("SELECT id FROM audit_logs LIMIT 1");
    const sampleAudit = res.rows[0];
    expect(sampleAudit).toBeDefined();

    await expect(
      pool.query("UPDATE audit_logs SET reason = $1 WHERE id = $2", [
        "tampered",
        sampleAudit!.id,
      ]),
    ).rejects.toThrow(/append-only/i);

    await expect(
      pool.query("DELETE FROM audit_logs WHERE id = $1", [sampleAudit!.id]),
    ).rejects.toThrow(/append-only/i);
  });

  test("demo role switcher signs in all 4 roles without rate limit, enforces API masking, and refuses restricted routes/APIs", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    // 1. Owner / Admin
    await page.goto("/login");
    await expect(page.getByText("Demo Role Switcher")).toBeVisible();
    await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("480", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Security Centre" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Demo Control" })).toBeVisible();

    const ownerLeadsRes = await page.request.get("/api/leads?limit=5");
    expect(ownerLeadsRes.status()).toBe(200);
    const ownerLeadsJson = await ownerLeadsRes.json();
    expect(ownerLeadsJson.scope).toBe("all");
    expect(ownerLeadsJson.items[0].contact.phone).toMatch(/^\+9190000/);

    const ownerAuditRes = await page.request.get("/api/audit-logs?limit=5");
    expect(ownerAuditRes.status()).toBe(200);
    const ownerAuditJson = await ownerAuditRes.json();
    expect(ownerAuditJson.items.some((e: { action: string }) => e.action === "login")).toBe(true);

    // Sign out
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    // 2. Manager
    await page.getByRole("button", { name: /Manager/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("480", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Demo Control" })).toHaveCount(0);

    const managerLeadsRes = await page.request.get("/api/leads?limit=5");
    expect(managerLeadsRes.status()).toBe(200);
    const managerLeadsJson = await managerLeadsRes.json();
    expect(managerLeadsJson.scope).toBe("all");
    expect(managerLeadsJson.items[0].contact.phone).toMatch(/^\+9190000/);

    await page.goto("/demo-control");
    await expect(page.getByText("Access restricted")).toBeVisible();

    // Sign out
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    // 3. Agent (scoped leads, masked API JSON, no Security Centre / Campaigns / audit-logs)
    await page.getByRole("button", { name: /Agent/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("My Assigned Leads")).toBeVisible();
    await expect(page.getByText("80", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Security Centre" })).toHaveCount(0);

    const agentLeadsRes = await page.request.get("/api/leads?limit=5");
    expect(agentLeadsRes.status()).toBe(200);
    const agentLeadsJson = await agentLeadsRes.json();
    expect(agentLeadsJson.scope).toBe("owner_only");
    for (const item of agentLeadsJson.items) {
      expect(item.contact.phone).toBeNull();
      expect(item.contact.email).toBeNull();
      expect(item.contact.canReveal).toBe(true);
      expect(item.contact.maskedPhone).toContain("•••••");
    }
    const agentAuditRes = await page.request.get("/api/audit-logs?limit=5");
    expect(agentAuditRes.status()).toBe(403);

    await page.goto("/security");
    await expect(page.getByText("Access restricted")).toBeVisible();

    // Sign out
    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    // 4. Marketing (aggregates only, /api/leads and /api/audit-logs return 403)
    await page.getByRole("button", { name: /Marketing/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Leads Captured (Aggregate)")).toBeVisible();
    await expect(page.getByRole("link", { name: "Leads", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Inbox", exact: true })).toHaveCount(0);

    const mktLeadsRes = await page.request.get("/api/leads?limit=5");
    expect(mktLeadsRes.status()).toBe(403);
    const mktAuditRes = await page.request.get("/api/audit-logs?limit=5");
    expect(mktAuditRes.status()).toBe(403);

    await page.goto("/leads");
    await expect(page.getByText("Access restricted")).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
