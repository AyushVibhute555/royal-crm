import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { buildApp } from "../src/app.js";
import { closePool, getDb } from "../src/db/client.js";
import { auditLogs, contacts, leads } from "../src/db/schema/index.js";
import { MAX_CSV_BYTES } from "../src/modules/leads/csv.js";

function extractCookie(setCookie: string | string[] | undefined): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return arr
    .map((entry) => entry.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signInAsRole(
  app: FastifyInstance,
  role: "owner_admin" | "manager" | "agent" | "marketing",
) {
  const res = await app.inject({
    method: "POST",
    url: "/api/demo/role-switch",
    payload: { role },
  });
  expect(res.statusCode).toBe(200);
  const cookie = extractCookie(res.headers["set-cookie"]);
  const sessionRes = await app.inject({
    method: "GET",
    url: "/api/session",
    headers: { cookie },
  });
  return {
    cookie,
    user: sessionRes.json().user as {
      id: string;
      orgId: string;
      role: string;
    },
  };
}

function buildMultipartCsv(params: {
  filename: string;
  content: Buffer | string;
  mimetype?: string;
  mapping?: Record<string, string | null>;
}) {
  const boundary = `----RoyalBoundary${randomUUID().replace(/-/g, "")}`;
  const chunks: Buffer[] = [];
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${params.filename}"\r\nContent-Type: ${params.mimetype ?? "text/csv"}\r\n\r\n`,
    ),
  );
  chunks.push(
    Buffer.isBuffer(params.content)
      ? params.content
      : Buffer.from(params.content, "utf8"),
  );
  chunks.push(Buffer.from("\r\n"));

  if (params.mapping) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="mapping"\r\n\r\n${JSON.stringify(params.mapping)}\r\n`,
      ),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));

  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe("M2b Pipeline Kanban & CSV Import/Export API", () => {
  let app: FastifyInstance;
  const createdLeadIds: string[] = [];
  const createdContactIds: string[] = [];

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    const db = getDb();
    if (createdLeadIds.length > 0) {
      await db.delete(leads).where(inArray(leads.id, createdLeadIds));
    }
    if (createdContactIds.length > 0) {
      await db.delete(contacts).where(inArray(contacts.id, createdContactIds));
    }
    await app.close();
    await closePool();
  });

  it("enforces role scoping on /api/pipeline, 50-card cap, and blocks Agent from Booked", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");

    const mktPipe = await app.inject({
      method: "GET",
      url: "/api/pipeline",
      headers: { cookie: marketing.cookie },
    });
    expect(mktPipe.statusCode).toBe(403);

    const ownerPipe = await app.inject({
      method: "GET",
      url: "/api/pipeline",
      headers: { cookie: owner.cookie },
    });
    expect(ownerPipe.statusCode).toBe(200);
    const ownerJson = ownerPipe.json();
    expect(ownerJson.scope).toBe("all");
    expect(ownerJson.columns).toHaveLength(8);
    for (const col of ownerJson.columns) {
      expect(col.items.length).toBeLessThanOrEqual(50);
    }

    const agentPipe = await app.inject({
      method: "GET",
      url: "/api/pipeline",
      headers: { cookie: agent.cookie },
    });
    expect(agentPipe.statusCode).toBe(200);
    const agentJson = agentPipe.json();
    expect(agentJson.scope).toBe("owner_only");
    const allAgentCards = agentJson.columns.flatMap(
      (c: { items: Array<{ ownerId: string | null; contact: { phone: string | null } }> }) =>
        c.items,
    );
    expect(allAgentCards.length).toBeGreaterThan(0);
    for (const card of allAgentCards) {
      expect(card.ownerId).toBe(agent.user.id);
      expect(card.contact.phone).toBeNull();
    }

    // Create a temporary lead owned by Agent, then verify Agent gets 403 moving to Booked while Manager succeeds
    const createRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: agent.cookie },
      payload: {
        fullName: `Booked Guard Test ${randomUUID().slice(0, 6)}`,
        phone: `9891${Math.floor(100000 + Math.random() * 899999)}`,
        source: "referral",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const testLeadId = createRes.json().item.id as string;
    createdLeadIds.push(testLeadId);
    createdContactIds.push(createRes.json().item.contact.id as string);

    // Stage 'booked' is refused on PATCH and bulk for all roles (only set via booking transaction)
    const agentBookRes = await app.inject({
      method: "PATCH",
      url: `/api/leads/${testLeadId}`,
      headers: { cookie: agent.cookie },
      payload: { stage: "booked" },
    });
    expect(agentBookRes.statusCode).toBe(400);
    expect(agentBookRes.json().error.message).toMatch(/booking flow/i);

    const agentBulkBook = await app.inject({
      method: "POST",
      url: "/api/leads/bulk",
      headers: { cookie: agent.cookie },
      payload: { leadIds: [testLeadId], action: "change_stage", stage: "booked" },
    });
    expect(agentBulkBook.statusCode).toBe(400);
    expect(agentBulkBook.json().error.message).toMatch(/booking flow/i);

    const mgrBookRes = await app.inject({
      method: "PATCH",
      url: `/api/leads/${testLeadId}`,
      headers: { cookie: manager.cookie },
      payload: { stage: "booked" },
    });
    expect(mgrBookRes.statusCode).toBe(400);
    expect(mgrBookRes.json().error.message).toMatch(/booking flow/i);
  });

  it("supports permissioned CSV import (BOM/semicolon/dedupe/error report) and refuses Agent/Marketing", async () => {
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");
    const db = getDb();

    // Sample download works
    const sample = await app.inject({
      method: "GET",
      url: "/api/leads/import/sample",
      headers: { cookie: manager.cookie },
    });
    expect(sample.statusCode).toBe(200);
    expect(sample.headers["content-type"]).toContain("text/csv");

    // Agent & Marketing cannot preview or confirm CSV import
    const smallCsv = buildMultipartCsv({
      filename: "leads.csv",
      content: "Full Name,Phone\nTest Buyer,9845011223",
    });
    for (const actor of [agent, marketing]) {
      const pRes = await app.inject({
        method: "POST",
        url: "/api/leads/import/preview",
        headers: { cookie: actor.cookie, "content-type": smallCsv.contentType },
        payload: smallCsv.body,
      });
      expect(pRes.statusCode).toBe(403);

      const cRes = await app.inject({
        method: "POST",
        url: "/api/leads/import/confirm",
        headers: { cookie: actor.cookie, "content-type": smallCsv.contentType },
        payload: smallCsv.body,
      });
      expect(cRes.statusCode).toBe(403);
    }

    // Binary / non-CSV rejected
    const xlsxPart = buildMultipartCsv({
      filename: "workbook.xlsx",
      mimetype:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      content: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]),
    });
    const badFileRes = await app.inject({
      method: "POST",
      url: "/api/leads/import/preview",
      headers: {
        cookie: manager.cookie,
        "content-type": xlsxPart.contentType,
      },
      payload: xlsxPart.body,
    });
    expect(badFileRes.statusCode).toBe(400);

    // Oversized upload (>2 MB) rejected
    const hugePart = buildMultipartCsv({
      filename: "oversized.csv",
      content: Buffer.alloc(MAX_CSV_BYTES + 1024, "a"),
    });
    const hugeRes = await app.inject({
      method: "POST",
      url: "/api/leads/import/preview",
      headers: {
        cookie: manager.cookie,
        "content-type": hugePart.contentType,
      },
      payload: hugePart.body,
    });
    expect(hugeRes.statusCode).toBe(413);

    // Manager previews & confirms mixed Excel semicolon CSV with UTF-8 BOM
    const uniqueSuffix = randomUUID().slice(0, 6);
    const validPhone = `9892${Math.floor(100000 + Math.random() * 899999)}`;
    const validEmail = `csv.valid.${uniqueSuffix}@example.invalid`;
    const csvContent = [
      "\uFEFFFull Name;Mobile Number;Email;Locality;Project",
      `=FormulaImport ${uniqueSuffix};${validPhone};${validEmail};Hebbal;Royal Greens`,
      `Duplicate Row ${uniqueSuffix};0${validPhone};;Hebbal;Royal Greens`,
      `Excel Sci Row ${uniqueSuffix};9.84501E+09;sci@example.invalid;Mysuru;Royal Heritage Layout`,
    ].join("\r\n");

    const upload = buildMultipartCsv({
      filename: "excel-semi.csv",
      content: csvContent,
    });

    const preview = await app.inject({
      method: "POST",
      url: "/api/leads/import/preview",
      headers: {
        cookie: manager.cookie,
        "content-type": upload.contentType,
      },
      payload: upload.body,
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().delimiter).toBe(";");
    expect(preview.json().summary).toEqual({
      newCount: 1,
      duplicateCount: 1,
      invalidCount: 1,
    });

    const confirm = await app.inject({
      method: "POST",
      url: "/api/leads/import/confirm",
      headers: {
        cookie: manager.cookie,
        "content-type": upload.contentType,
      },
      payload: upload.body,
    });
    expect(confirm.statusCode).toBe(200);
    const confirmBody = confirm.json();
    expect(confirmBody.importedCount).toBe(1);
    expect(confirmBody.duplicateCount).toBe(1);
    expect(confirmBody.invalidCount).toBe(1);
    expect(confirmBody.errorReportCsv).toContain("Duplicate Row");
    expect(confirmBody.errorReportCsv).toContain("scientific notation");

    // Verify imported lead uses source = "import" and clean cleanup tracking
    const [importedLead] = await db
      .select({
        id: leads.id,
        contactId: leads.contactId,
        source: leads.source,
      })
      .from(leads)
      .innerJoin(contacts, eq(leads.contactId, contacts.id))
      .where(eq(contacts.primaryPhoneE164, `+91${validPhone}`))
      .limit(1);
    expect(importedLead).toBeTruthy();
    expect(importedLead?.source).toBe("import");
    if (importedLead) {
      createdLeadIds.push(importedLead.id);
      createdContactIds.push(importedLead.contactId);

      const importedDetail = await app.inject({
        method: "GET",
        url: `/api/leads/${importedLead.id}`,
        headers: { cookie: manager.cookie },
      });
      expect(importedDetail.statusCode).toBe(200);
      expect(importedDetail.json().consent.status).toBe("legacy_unverified");
    }

    // Verify "import" audit log written
    const [importAudit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.actorUserId, manager.user.id),
          eq(auditLogs.action, "import"),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(importAudit).toBeTruthy();
  });

  it("restricts CSV export to Owner/Admin, requires reason, defaults to masked, escapes CSV injection, and audits export", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");
    const db = getDb();

    // Manager, Agent, and Marketing must be refused with 403
    for (const actor of [manager, agent, marketing]) {
      const denied = await app.inject({
        method: "POST",
        url: "/api/leads/export",
        headers: { cookie: actor.cookie },
        payload: { reason: "Unauthorized check", filters: {} },
      });
      expect(denied.statusCode).toBe(403);
    }

    // Missing reason returns 400
    const noReason = await app.inject({
      method: "POST",
      url: "/api/leads/export",
      headers: { cookie: owner.cookie },
      payload: { reason: " ", filters: {} },
    });
    expect(noReason.statusCode).toBe(400);

    // Create a formula-named lead to prove export neutralization
    const formulaSuffix = randomUUID().slice(0, 5);
    const formulaPhone = `9893${Math.floor(100000 + Math.random() * 899999)}`;
    const formulaRes = await app.inject({
      method: "POST",
      url: "/api/leads",
      headers: { cookie: owner.cookie },
      payload: {
        fullName: `=CMD|calc ${formulaSuffix}`,
        phone: formulaPhone,
        locality: "Sarjapur",
        source: "meta",
      },
    });
    expect(formulaRes.statusCode).toBe(201);
    createdLeadIds.push(formulaRes.json().item.id as string);
    createdContactIds.push(formulaRes.json().item.contact.id as string);

    // Default export (masked contacts, scoped by q)
    const maskedExport = await app.inject({
      method: "POST",
      url: "/api/leads/export",
      headers: { cookie: owner.cookie },
      payload: {
        reason: "M2b masked export audit test",
        includeUnmasked: false,
        filters: { q: formulaSuffix },
      },
    });
    expect(maskedExport.statusCode).toBe(200);
    expect(maskedExport.headers["content-type"]).toContain("text/csv");
    expect(maskedExport.body).toContain("'=CMD|calc");
    expect(maskedExport.body).toContain("98•••••");
    expect(maskedExport.body).not.toContain(`+91${formulaPhone}`);

    // Unmasked explicit export
    const unmaskedExport = await app.inject({
      method: "POST",
      url: "/api/leads/export",
      headers: { cookie: owner.cookie },
      payload: {
        reason: "Owner explicit unmasked audit test",
        includeUnmasked: true,
        filters: { q: formulaSuffix },
      },
    });
    expect(unmaskedExport.statusCode).toBe(200);
    expect(unmaskedExport.body).toContain(`'+91${formulaPhone}`);

    const [exportAudit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.actorUserId, owner.user.id),
          eq(auditLogs.action, "export"),
          eq(auditLogs.reason, "Owner explicit unmasked audit test"),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(exportAudit).toBeTruthy();
    expect(exportAudit?.metadata).toMatchObject({
      rowCount: 1,
      includeUnmasked: true,
    });
  });
});
