import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closePool, getDb } from "../src/db/client.js";
import {
  consentRecords,
  contacts,
  leads,
  organizations,
} from "../src/db/schema/index.js";

class RollbackSignal extends Error {
  constructor() {
    super("intentional_rollback");
  }
}

describe("STEP 0(a): corrective consent backfill migration", () => {
  afterAll(async () => {
    await closePool();
  });

  it("converts import-sourced consent records from granted to legacy_unverified without touching organic granted rows", async () => {
    const db = getDb();
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), "drizzle/0006_consent_import_backfill.sql"),
      "utf8",
    );

    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    expect(org).toBeTruthy();

    await expect(
      db.transaction(async (tx) => {
        const [importContact] = await tx
          .insert(contacts)
          .values({
            orgId: org!.id,
            fullName: "Backfill Synthetic Import",
            primaryPhoneE164: "+919900000101",
            isDemoSeed: false,
          })
          .returning({ id: contacts.id });

        const [importLead] = await tx
          .insert(leads)
          .values({
            orgId: org!.id,
            contactId: importContact!.id,
            fullName: "Backfill Synthetic Import",
            source: "import",
            stage: "new",
            status: "active",
            isDemoSeed: false,
          })
          .returning({ id: leads.id });

        const [grantedImportConsent] = await tx
          .insert(consentRecords)
          .values({
            orgId: org!.id,
            contactId: importContact!.id,
            leadId: importLead!.id,
            source: "import",
            channel: "csv_import",
            purpose: "marketing_updates",
            status: "granted",
            noticeVersion: "v1.0-2026",
            noticeText: "Old buggy default granted row",
          })
          .returning({ id: consentRecords.id });

        const [organicConsent] = await tx
          .insert(consentRecords)
          .values({
            orgId: org!.id,
            contactId: importContact!.id,
            leadId: null,
            source: "meta",
            channel: "lead_form",
            purpose: "marketing_updates",
            status: "granted",
            noticeVersion: "v1.0-2026",
            noticeText: "Explicit organic opt-in",
          })
          .returning({ id: consentRecords.id });

        await tx.execute(migrationSql);

        const [afterImport] = await tx
          .select()
          .from(consentRecords)
          .where(eq(consentRecords.id, grantedImportConsent!.id));
        const [afterOrganic] = await tx
          .select()
          .from(consentRecords)
          .where(eq(consentRecords.id, organicConsent!.id));

        expect(afterImport?.status).toBe("legacy_unverified");
        expect(afterImport?.noticeText).toContain("legacy_unverified");
        expect(afterOrganic?.status).toBe("granted");

        throw new RollbackSignal();
      }),
    ).rejects.toThrow("intentional_rollback");
  });
});
