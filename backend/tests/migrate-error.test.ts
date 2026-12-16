import { describe, expect, it } from "vitest";
import { formatMigrationError } from "../src/db/migration-error.js";

describe("STEP 0(d): migrate error formatting", () => {
  it("extracts PostgreSQL error code & message from error.cause while scrubbing connection strings", () => {
    const wrapped = new Error("Failed query: ALTER TABLE foo", {
      cause: Object.assign(new Error('column "bar" does not exist'), {
        code: "42703",
        detail: "Failed connecting via postgresql://royal_app:SuperSecret99@db.example:5432/royalcrm",
      }),
    });

    const formatted = formatMigrationError(wrapped);
    expect(formatted).toContain("PostgreSQL [42703]");
    expect(formatted).toContain('column "bar" does not exist');
    expect(formatted).toContain("postgresql://***REDACTED***");
    expect(formatted).not.toContain("SuperSecret99");
  });
});
