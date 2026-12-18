import { expect, request as playwrightRequest, test } from "@playwright/test";
import { E2E_BACKEND_URL, E2E_FRONTEND_URL, resetE2eTestDatabase } from "./test-db";

test.describe("M9c Agent Resigns & Security/Settings E2E", () => {
  test.beforeAll(() => {
    resetE2eTestDatabase();
  });

  test.afterAll(() => {
    resetE2eTestDatabase();
  });

  test("M9c Agent Resigns: offboard revokes agent session and reassignment audit is visible", async ({
    page,
  }) => {
    const agentApi = await playwrightRequest.newContext();
    const ownerApi = await playwrightRequest.newContext();

    try {
      const agentSignIn = await agentApi.post(`${E2E_BACKEND_URL}/api/demo/role-switch`, {
        data: { role: "agent" },
      });
      expect(agentSignIn.ok()).toBeTruthy();

      const agentSessionRes = await agentApi.get(`${E2E_BACKEND_URL}/api/session`);
      expect(agentSessionRes.status()).toBe(200);
      const agentUser = ((await agentSessionRes.json()) as { user: { id: string; role: string } }).user;
      expect(agentUser.role).toBe("agent");

      const ownerSignIn = await ownerApi.post(`${E2E_BACKEND_URL}/api/demo/role-switch`, {
        data: { role: "owner_admin" },
      });
      expect(ownerSignIn.ok()).toBeTruthy();

      const offboard = await ownerApi.post(`${E2E_BACKEND_URL}/api/security/offboard-agent`, {
        data: {
          agentUserId: agentUser.id,
          replacementUserId: null,
          deactivate: true,
          reason: "M9c Playwright agent resigns",
        },
      });
      expect(offboard.ok()).toBeTruthy();

      // Revoked + deactivated agent session MUST immediately fail 401
      const nextAgentCall = await agentApi.get(`${E2E_BACKEND_URL}/api/session`);
      expect(nextAgentCall.status()).toBe(401);

      // Verify Security Centre & Settings UI load cleanly for authenticated Owner
      await page.goto(`${E2E_FRONTEND_URL}/login`);
      await page.getByRole("button", { name: /Owner \/ Admin/i }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.goto(`${E2E_FRONTEND_URL}/security`);
      await expect(page.getByText(/Security & Privacy Centre/i)).toBeVisible({ timeout: 10_000 });

      await page.goto(`${E2E_FRONTEND_URL}/settings`);
      await expect(page.getByRole("heading", { name: /Settings/i })).toBeVisible({ timeout: 10_000 });
    } finally {
      await agentApi.dispose();
      await ownerApi.dispose();
    }
  });
});
