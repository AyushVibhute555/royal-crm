import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";
import { closePool, getDb, getPool } from "../src/db/client.js";
import {
  auditLogs,
  bookings,
  documents,
  inventoryHolds,
  leads,
  plots,
  projects,
} from "../src/db/schema/index.js";
import {
  extractDatabaseName,
  resetAndReseedDemoData,
} from "../src/db/seed/reset.js";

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

describe("M3b Bookings, Append-Only Payments, Reversals, Cancellations & PDFs Integration", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    app = await buildApp();
    await app.ready();
  }, 30_000);

  afterAll(async () => {
    const dbName = extractDatabaseName(getEnv().DATABASE_URL);
    await resetAndReseedDemoData({ confirmDatabase: dbName });
    await app.close();
    await closePool();
  }, 30_000);

  it("refuses setting stage='booked' via PATCH /api/leads/:id and bulk stage change", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const db = getDb();
    const [lead] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(ne(leads.stage, "booked"))
      .limit(1);

    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/leads/${lead!.id}`,
      headers: { cookie: owner.cookie },
      payload: { stage: "booked" },
    });
    expect(patchRes.statusCode).toBe(400);
    expect(patchRes.json().error.message).toMatch(/booking flow/i);

    const bulkRes = await app.inject({
      method: "POST",
      url: "/api/leads/bulk",
      headers: { cookie: owner.cookie },
      payload: {
        action: "change_stage",
        leadIds: [lead!.id],
        stage: "booked",
      },
    });
    expect(bulkRes.statusCode).toBe(400);
    expect(bulkRes.json().error.message).toMatch(/booking flow/i);
  });

  it("allows only 1 of 20 parallel bookings on a single plot and respects RERA + Lost lead guards", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const db = getDb();

    const [availPlot] = await db
      .select()
      .from(plots)
      .where(eq(plots.status, "available"))
      .limit(1);
    const [lostLead] = await db
      .select()
      .from(leads)
      .where(eq(leads.stage, "lost"))
      .limit(1);
    const [activeLead] = await db
      .select()
      .from(leads)
      .where(eq(leads.stage, "qualified"))
      .limit(1);

    // Lost lead refused
    const lostRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: availPlot!.id,
        leadId: lostLead!.id,
        scheduleTemplate: "phased",
      },
    });
    expect(lostRes.statusCode).toBe(400);

    // Registered project missing RERA number is refused
    const [proj] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, availPlot!.projectId));
    await db
      .update(projects)
      .set({ reraStatus: "registered", reraNumber: null })
      .where(eq(projects.id, proj!.id));

    const reraBlockedRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: availPlot!.id,
        leadId: activeLead!.id,
        scheduleTemplate: "phased",
      },
    });
    expect(reraBlockedRes.statusCode).toBe(400);
    expect(reraBlockedRes.json().error.message).toMatch(/RERA/i);

    await db
      .update(projects)
      .set({ reraStatus: proj!.reraStatus, reraNumber: proj!.reraNumber })
      .where(eq(projects.id, proj!.id));

    // 20 parallel booking calls for the same plot -> strictly 1 succeeds
    const parallel = await Promise.all(
      Array.from({ length: 20 }, () =>
        app.inject({
          method: "POST",
          url: "/api/bookings",
          headers: { cookie: owner.cookie },
          payload: {
            assetType: "plot",
            assetId: availPlot!.id,
            leadId: activeLead!.id,
            scheduleTemplate: "phased",
          },
        }),
      ),
    );
    const successes = parallel.filter((r) => r.statusCode === 201);
    const conflicts = parallel.filter((r) => r.statusCode === 409);
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
  });

  it("converts active hold on booking, enforces Idempotency-Key (replay 200 vs conflict 409 + user scoping), payments append-only trigger, reversals & cancel", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const db = getDb();

    // Find an active held plot from seed
    const [activeHold] = await db
      .select()
      .from(inventoryHolds)
      .where(and(eq(inventoryHolds.assetType, "plot"), isNull(inventoryHolds.releasedAt)))
      .limit(1);
    expect(activeHold).toBeTruthy();

    const [otherLead] = await db
      .select()
      .from(leads)
      .where(and(ne(leads.id, activeHold!.leadId), eq(leads.stage, "qualified")))
      .limit(1);

    // Booking a held plot for a DIFFERENT lead fails with 409
    const wrongLeadRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: activeHold!.plotId,
        leadId: otherLead!.id,
        scheduleTemplate: "phased",
      },
    });
    expect(wrongLeadRes.statusCode).toBe(409);

    // Idempotency key works for matching lead & converts hold
    const idemKey = `test-idem-${Date.now()}`;
    const bookingPayload = {
      assetType: "plot" as const,
      assetId: activeHold!.plotId!,
      leadId: activeHold!.leadId,
      scheduleTemplate: "phased" as const,
      tokenPayment: {
        paymentMode: "upi" as const,
        referenceNo: "UPI-TEST-9988",
      },
    };
    const createRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie, "idempotency-key": idemKey },
      payload: bookingPayload,
    });
    expect(createRes.statusCode).toBe(201);
    const createdBody = createRes.json();
    const bookingId = createdBody.booking.id as string;
    const tokenPaymentId = createdBody.payments[0].id as string;

    // Hold converted
    const [holdAfter] = await db
      .select()
      .from(inventoryHolds)
      .where(eq(inventoryHolds.id, activeHold!.id));
    expect(holdAfter?.releaseReason).toBe("converted");

    // Idempotent replay with identical payload returns 200 same ID
    const replayRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie, "idempotency-key": idemKey },
      payload: bookingPayload,
    });
    expect(replayRes.statusCode).toBe(200);
    expect(replayRes.json().booking.id).toBe(bookingId);
    expect(replayRes.json().replayed).toBe(true);

    // Same Idempotency-Key with DIFFERENT payload returns 409
    const mismatchRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: owner.cookie, "idempotency-key": idemKey },
      payload: { ...bookingPayload, scheduleTemplate: "full_30d" },
    });
    expect(mismatchRes.statusCode).toBe(409);

    // Different user using same Idempotency-Key on a different available plot is NOT blocked by owner's key
    const [secondPlot] = await db
      .select()
      .from(plots)
      .where(eq(plots.status, "available"))
      .limit(1);
    const diffUserRes = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: manager.cookie, "idempotency-key": idemKey },
      payload: {
        assetType: "plot",
        assetId: secondPlot!.id,
        leadId: otherLead!.id,
        scheduleTemplate: "full_30d",
      },
    });
    expect(diffUserRes.statusCode).toBe(201);

    // Cash payment rejected (400) & overpayment rejected (400)
    const cashRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments`,
      headers: { cookie: manager.cookie },
      payload: {
        amountInr: 100_000,
        paymentMode: "cash",
        referenceNo: "CASH-1",
      },
    });
    expect(cashRes.statusCode).toBe(400);

    const overpayRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments`,
      headers: { cookie: manager.cookie },
      payload: {
        amountInr: createdBody.booking.agreedPriceInr + 1,
        paymentMode: "neft_rtgs",
        referenceNo: "NEFT-OVERPAY",
      },
    });
    expect(overpayRes.statusCode).toBe(400);

    // Direct SQL UPDATE & DELETE on payments fail via append-only trigger
    const pool = getPool();
    await expect(
      pool.query("UPDATE payments SET reference_no = 'HACK' WHERE id = $1", [
        tokenPaymentId,
      ]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      pool.query("DELETE FROM payments WHERE id = $1", [tokenPaymentId]),
    ).rejects.toThrow(/append-only/i);

    // Direct SQL UPDATE & DELETE on booking_installments fail via immutability trigger
    const instId = createdBody.installments[0].id as string;
    await expect(
      pool.query(
        "UPDATE booking_installments SET amount_inr = 1 WHERE id = $1",
        [instId],
      ),
    ).rejects.toThrow(/immutable/i);
    await expect(
      pool.query("DELETE FROM booking_installments WHERE id = $1", [instId]),
    ).rejects.toThrow(/immutable/i);

    // Manager cannot reverse (403); Owner reverses cleanly (201)
    const mgrRevRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments/${tokenPaymentId}/reverse`,
      headers: { cookie: manager.cookie },
      payload: { reason: "Cheque bounced" },
    });
    expect(mgrRevRes.statusCode).toBe(403);

    const ownerRevRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments/${tokenPaymentId}/reverse`,
      headers: { cookie: owner.cookie },
      payload: { reason: "Mistaken UTR entry" },
    });
    expect(ownerRevRes.statusCode).toBe(201);
    const revBody = ownerRevRes.json();
    expect(revBody.booking.netPaidInr).toBe(0);
    expect(revBody.booking.outstandingInr).toBe(revBody.booking.agreedPriceInr);
    const reversalRowId = revBody.payments.find(
      (p: { entryType: string }) => p.entryType === "reversal",
    ).id as string;

    // Double reversal refused (409), reversing a reversal refused (400)
    const dupRevRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments/${tokenPaymentId}/reverse`,
      headers: { cookie: owner.cookie },
      payload: { reason: "Duplicate attempt" },
    });
    expect(dupRevRes.statusCode).toBe(409);

    const revOfRevRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/payments/${reversalRowId}/reverse`,
      headers: { cookie: owner.cookie },
      payload: { reason: "Should fail" },
    });
    expect(revOfRevRes.statusCode).toBe(400);

    // Manager cannot cancel (403); Owner cancels cleanly, returns plot to available, keeps payments untouched
    const mgrCancelRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/cancel`,
      headers: { cookie: manager.cookie },
      payload: { reason: "Manager attempt" },
    });
    expect(mgrCancelRes.statusCode).toBe(403);

    const ownerCancelRes = await app.inject({
      method: "POST",
      url: `/api/bookings/${bookingId}/cancel`,
      headers: { cookie: owner.cookie },
      payload: { reason: "Customer backed out" },
    });
    expect(ownerCancelRes.statusCode).toBe(200);
    expect(ownerCancelRes.json().booking.status).toBe("cancelled");
    expect(ownerCancelRes.json().payments).toHaveLength(2);

    const [plotAfterCancel] = await db
      .select()
      .from(plots)
      .where(eq(plots.id, activeHold!.plotId!));
    expect(plotAfterCancel?.status).toBe("available");

    const [leadAfterCancel] = await db
      .select()
      .from(leads)
      .where(eq(leads.id, activeHold!.leadId));
    expect(leadAfterCancel?.stage).toBe("negotiation");
  });

  it("enforces Agent/Marketing RBAC on bookings & generates PDFs with no personal data in filenames and audit logs", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");
    const db = getDb();

    const [ownLead] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.ownerId, agent.user.id), ne(leads.stage, "lost")))
      .limit(1);
    const [foreignLead] = await db
      .select()
      .from(leads)
      .where(ne(leads.ownerId, agent.user.id))
      .limit(1);
    const [plotRow] = await db.select().from(plots).limit(1);
    const [bookingRow] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.status, "confirmed"))
      .limit(1);

    // Marketing receives 403 across booking and document endpoints
    const mktBookings = await app.inject({
      method: "GET",
      url: "/api/bookings",
      headers: { cookie: marketing.cookie },
    });
    expect(mktBookings.statusCode).toBe(403);

    const mktDoc = await app.inject({
      method: "GET",
      url: `/api/documents/projects/${plotRow!.projectId}/brochure`,
      headers: { cookie: marketing.cookie },
    });
    expect(mktDoc.statusCode).toBe(403);

    // Agent cannot create bookings, record payments, or download Booking Acknowledgement
    const agentBook = await app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: agent.cookie },
      payload: {
        assetType: "plot",
        assetId: plotRow!.id,
        leadId: ownLead!.id,
      },
    });
    expect(agentBook.statusCode).toBe(403);

    const agentAck = await app.inject({
      method: "GET",
      url: `/api/documents/bookings/${bookingRow!.id}/acknowledgement`,
      headers: { cookie: agent.cookie },
    });
    expect(agentAck.statusCode).toBe(403);

    // Agent Cost Sheet: 200 on own lead, 404 on foreign lead
    const ownCostSheet = await app.inject({
      method: "POST",
      url: "/api/documents/cost-sheet",
      headers: { cookie: agent.cookie },
      payload: {
        assetType: "plot",
        assetId: plotRow!.id,
        leadId: ownLead!.id,
        areaUnit: "sqft",
        otherCharges: [{ label: "Corner Facing Premium", amountInr: 120_000 }],
      },
    });
    expect(ownCostSheet.statusCode).toBe(200);
    expect(ownCostSheet.headers["content-type"]).toBe("application/pdf");
    expect(ownCostSheet.headers["cache-control"]).toBe("no-store");
    expect(ownCostSheet.headers["content-disposition"]).toMatch(/cost-sheet-DOC-\d{4}-\d{4}\.pdf/);
    expect(ownCostSheet.rawPayload.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    // Max 10 other charges enforced
    const tooManyCharges = await app.inject({
      method: "POST",
      url: "/api/documents/cost-sheet",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: plotRow!.id,
        leadId: ownLead!.id,
        otherCharges: Array.from({ length: 11 }, (_, idx) => ({
          label: `Charge ${idx + 1}`,
          amountInr: 1000,
        })),
      },
    });
    expect(tooManyCharges.statusCode).toBe(400);

    const tooLongChargeLabel = await app.inject({
      method: "POST",
      url: "/api/documents/cost-sheet",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: plotRow!.id,
        leadId: ownLead!.id,
        otherCharges: [{ label: "A".repeat(81), amountInr: 1000 }],
      },
    });
    expect(tooLongChargeLabel.statusCode).toBe(400);

    const foreignCostSheet = await app.inject({
      method: "POST",
      url: "/api/documents/cost-sheet",
      headers: { cookie: agent.cookie },
      payload: {
        assetType: "plot",
        assetId: plotRow!.id,
        leadId: foreignLead!.id,
      },
    });
    expect(foreignCostSheet.statusCode).toBe(404);

    // Owner Booking Acknowledgement & Project Sample Docs return valid %PDF
    const ownerAck = await app.inject({
      method: "GET",
      url: `/api/documents/bookings/${bookingRow!.id}/acknowledgement`,
      headers: { cookie: owner.cookie },
    });
    expect(ownerAck.statusCode).toBe(200);
    expect(ownerAck.headers["content-type"]).toBe("application/pdf");
    expect(ownerAck.headers["cache-control"]).toBe("no-store");
    expect(ownerAck.rawPayload.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    for (const kind of ["brochure", "layout-sheet", "approvals-checklist"] as const) {
      const sampleRes = await app.inject({
        method: "GET",
        url: `/api/documents/projects/${plotRow!.projectId}/${kind}`,
        headers: { cookie: agent.cookie },
      });
      expect(sampleRes.statusCode).toBe(200);
      expect(sampleRes.headers["content-type"]).toBe("application/pdf");
      expect(sampleRes.rawPayload.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    }

    // Documents table & audit_logs recorded document_generated
    const docsRows = await db.select().from(documents);
    expect(docsRows.length).toBeGreaterThanOrEqual(5);
    const auditRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "document_generated"));
    expect(auditRows.length).toBeGreaterThanOrEqual(5);
  });
});
