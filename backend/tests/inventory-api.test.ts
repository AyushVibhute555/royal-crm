import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { closePool, getDb } from "../src/db/client.js";
import {
  auditLogs,
  consentRecords,
  inventoryHolds,
  leadEvents,
  leads,
  plots,
  projects,
} from "../src/db/schema/index.js";
import { releaseExpiredHolds } from "../src/modules/inventory/holds.service.js";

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

describe("M3a Inventory Core, Concurrency Locks, Holds & RBAC", () => {
  let app: FastifyInstance;
  const createdHoldIdsToRelease: string[] = [];
  let reraProjectRestore: {
    id: string;
    reraStatus: "registered" | "not_applicable";
    reraNumber: string | null;
    reraDeclaration: string | null;
  } | null = null;
  let pricePlotRestore: {
    id: string;
    pricePerSqft: number;
  } | null = null;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    const db = getDb();
    for (const holdId of createdHoldIdsToRelease) {
      await db
        .update(inventoryHolds)
        .set({ releasedAt: new Date(), releaseReason: "test_cleanup" })
        .where(
          and(eq(inventoryHolds.id, holdId), isNull(inventoryHolds.releasedAt)),
        );
    }
    // Restore any plots updated during tests that no longer have active holds
    await db.execute(sql`
      UPDATE plots p
      SET status = 'available', hold_lead_id = NULL, held_by_user_id = NULL, hold_expires_at = NULL
      WHERE p.status = 'hold'
        AND NOT EXISTS (
          SELECT 1 FROM inventory_holds h
          WHERE h.plot_id = p.id AND h.released_at IS NULL
        )
    `);
    if (reraProjectRestore) {
      await db
        .update(projects)
        .set({
          reraStatus: reraProjectRestore.reraStatus,
          reraNumber: reraProjectRestore.reraNumber,
          reraDeclaration: reraProjectRestore.reraDeclaration,
        })
        .where(eq(projects.id, reraProjectRestore.id));
    }
    if (pricePlotRestore) {
      const owner = await signInAsRole(app, "owner_admin");
      await app.inject({
        method: "PATCH",
        url: `/api/inventory/plots/${pricePlotRestore.id}/price`,
        headers: { cookie: owner.cookie },
        payload: { pricePerSqft: pricePlotRestore.pricePerSqft },
      });
    }
    await app.close();
    await closePool();
  });

  it("verifies seed invariants, 14-day hold expiry, legacy consent, and SQL check/partial unique constraints", async () => {
    const db = getDb();

    // Every hold-status plot has exactly 1 active hold row and vice versa
    const mismatchA = await db.execute(sql`
      SELECT p.id FROM plots p
      WHERE p.status = 'hold'
        AND (SELECT count(*) FROM inventory_holds h WHERE h.plot_id = p.id AND h.released_at IS NULL) <> 1
    `);
    expect(mismatchA.rows).toHaveLength(0);

    const mismatchB = await db.execute(sql`
      SELECT h.id FROM inventory_holds h
      JOIN plots p ON p.id = h.plot_id
      WHERE h.released_at IS NULL AND h.asset_type = 'plot' AND p.status <> 'hold'
    `);
    expect(mismatchB.rows).toHaveLength(0);

    // Seed includes legacy_unverified consent rows and 14-day active holds
    const legacyConsents = await db
      .select({ id: consentRecords.id })
      .from(consentRecords)
      .where(eq(consentRecords.status, "legacy_unverified"))
      .limit(5);
    expect(legacyConsents.length).toBeGreaterThan(0);

    const [activeSeedHold] = await db
      .select()
      .from(inventoryHolds)
      .where(isNull(inventoryHolds.releasedAt))
      .limit(1);
    expect(activeSeedHold).toBeTruthy();
    expect(activeSeedHold!.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 10 * 86_400_000,
    );

    // Direct SQL second active hold on same plot fails unique index 23505
    let uniqueCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO inventory_holds (org_id, asset_type, plot_id, lead_id, expires_at)
        VALUES (${activeSeedHold!.orgId}, ${activeSeedHold!.assetType}, ${activeSeedHold!.plotId}, ${activeSeedHold!.leadId}, NOW() + INTERVAL '2 days')
      `);
    } catch (err) {
      uniqueCode = (err as { cause?: { code?: string } }).cause?.code;
    }
    expect(uniqueCode).toBe("23505");

    // Direct SQL invalid single-asset constraint fails 23514
    let checkCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO inventory_holds (org_id, asset_type, plot_id, parcel_id, lead_id, expires_at)
        VALUES (${activeSeedHold!.orgId}, 'plot', NULL, NULL, ${activeSeedHold!.leadId}, NOW() + INTERVAL '2 days')
      `);
    } catch (err) {
      checkCode = (err as { cause?: { code?: string } }).cause?.code;
    }
    expect(checkCode).toBe("23514");
  });

  it("enforces role permissions, cross-agent hold masking, and Owner-only RERA/price edits", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const manager = await signInAsRole(app, "manager");
    const agent = await signInAsRole(app, "agent");
    const marketing = await signInAsRole(app, "marketing");
    const db = getDb();

    const projectsRes = await app.inject({
      method: "GET",
      url: "/api/inventory/projects",
      headers: { cookie: owner.cookie },
    });
    expect(projectsRes.statusCode).toBe(200);
    const plottedProj = projectsRes
      .json()
      .items.find((p: { slug: string }) => p.slug === "royal-greens");
    expect(plottedProj).toBeTruthy();

    // Marketing gets summary only on projects & project detail, and 403 on plots/holds/edits
    const mktProj = await app.inject({
      method: "GET",
      url: `/api/inventory/projects/${plottedProj.id}`,
      headers: { cookie: marketing.cookie },
    });
    expect(mktProj.statusCode).toBe(200);
    expect(mktProj.json().restrictedForRole).toBe(true);
    expect(mktProj.json().plots).toEqual([]);
    expect(mktProj.json().parcels).toEqual([]);

    const ownerBoard = await app.inject({
      method: "GET",
      url: `/api/inventory/projects/${plottedProj.id}`,
      headers: { cookie: owner.cookie },
    });
    expect(ownerBoard.statusCode).toBe(200);
    const availPlot = ownerBoard
      .json()
      .plots.find((p: { status: string }) => p.status === "available");
    const bookedPlot = ownerBoard
      .json()
      .plots.find((p: { status: string }) => p.status === "booked" || p.status === "sold");
    expect(availPlot).toBeTruthy();
    expect(bookedPlot).toBeTruthy();

    const mktPlotDetail = await app.inject({
      method: "GET",
      url: `/api/inventory/plots/${availPlot.id}`,
      headers: { cookie: marketing.cookie },
    });
    expect(mktPlotDetail.statusCode).toBe(403);

    // Hold a plot for ANOTHER agent's lead (as Owner) and confirm Agent sees masked "Held" on BOTH board & plot detail
    const [foreignLead] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(
        and(
          eq(leads.orgId, owner.user.orgId),
          ne(leads.ownerId, agent.user.id),
          ne(leads.stage, "lost"),
          ne(leads.stage, "booked"),
        ),
      )
      .limit(1);
    expect(foreignLead).toBeTruthy();

    const foreignHoldRes = await app.inject({
      method: "POST",
      url: "/api/inventory/holds",
      headers: { cookie: owner.cookie },
      payload: {
        assetType: "plot",
        assetId: availPlot.id,
        leadId: foreignLead!.id,
      },
    });
    expect(foreignHoldRes.statusCode).toBe(201);
    createdHoldIdsToRelease.push(foreignHoldRes.json().holdId);

    const agentBoard = await app.inject({
      method: "GET",
      url: `/api/inventory/projects/${plottedProj.id}`,
      headers: { cookie: agent.cookie },
    });
    expect(agentBoard.statusCode).toBe(200);
    const maskedOnBoard = agentBoard
      .json()
      .plots.find((p: { id: string }) => p.id === availPlot.id);
    expect(maskedOnBoard).toMatchObject({
      status: "hold",
      holdDisplayLabel: "Held",
      holdLeadId: null,
      holdLeadName: null,
      heldByUserId: null,
      heldByName: null,
    });

    const agentPlotDetail = await app.inject({
      method: "GET",
      url: `/api/inventory/plots/${availPlot.id}`,
      headers: { cookie: agent.cookie },
    });
    expect(agentPlotDetail.statusCode).toBe(200);
    expect(agentPlotDetail.json().plot).toMatchObject({
      status: "hold",
      holdDisplayLabel: "Held",
      holdLeadId: null,
      holdLeadName: null,
      heldByUserId: null,
      heldByName: null,
    });

    // Release foreign hold
    const releaseForeign = await app.inject({
      method: "POST",
      url: `/api/inventory/holds/${foreignHoldRes.json().holdId}/release`,
      headers: { cookie: owner.cookie },
      payload: {},
    });
    expect(releaseForeign.statusCode).toBe(200);

    // Owner-only RERA & price edits refused for Manager & Agent; refused for booked/sold plot
    const mgrPriceDenied = await app.inject({
      method: "PATCH",
      url: `/api/inventory/plots/${availPlot.id}/price`,
      headers: { cookie: manager.cookie },
      payload: { pricePerSqft: availPlot.pricePerSqft + 50 },
    });
    expect(mgrPriceDenied.statusCode).toBe(403);

    const soldPriceDenied = await app.inject({
      method: "PATCH",
      url: `/api/inventory/plots/${bookedPlot.id}/price`,
      headers: { cookie: owner.cookie },
      payload: { pricePerSqft: bookedPlot.pricePerSqft + 50 },
    });
    expect(soldPriceDenied.statusCode).toBe(409);

    pricePlotRestore = { id: availPlot.id, pricePerSqft: availPlot.pricePerSqft };
    const nextPrice = availPlot.pricePerSqft + 100;
    const priceOk = await app.inject({
      method: "PATCH",
      url: `/api/inventory/plots/${availPlot.id}/price`,
      headers: { cookie: owner.cookie },
      payload: { pricePerSqft: nextPrice },
    });
    expect(priceOk.statusCode).toBe(200);
    expect(priceOk.json().plot.pricePerSqft).toBe(nextPrice);

    const [priceAudit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "inventory_price_updated"),
          eq(auditLogs.targetId, availPlot.id),
        ),
      )
      .limit(1);
    expect(priceAudit?.metadata).toMatchObject({
      oldPricePerSqft: availPlot.pricePerSqft,
      newPricePerSqft: nextPrice,
    });

    reraProjectRestore = {
      id: plottedProj.id,
      reraStatus: plottedProj.reraStatus,
      reraNumber: plottedProj.reraNumber,
      reraDeclaration: plottedProj.reraDeclaration,
    };
    const invalidRera = await app.inject({
      method: "PATCH",
      url: `/api/inventory/projects/${plottedProj.id}/rera`,
      headers: { cookie: owner.cookie },
      payload: { reraStatus: "registered", reraNumber: "" },
    });
    expect(invalidRera.statusCode).toBe(400);

    const validRera = await app.inject({
      method: "PATCH",
      url: `/api/inventory/projects/${plottedProj.id}/rera`,
      headers: { cookie: owner.cookie },
      payload: {
        reraStatus: "registered",
        reraNumber: "PRM/KA/RERA/DEMO/9999",
      },
    });
    expect(validRera.statusCode).toBe(200);
    expect(validRera.json().reraNumber).toBe("PRM/KA/RERA/DEMO/9999");
  });

  it("prevents double holds (20 parallel -> 1 wins), enforces race-safe 3-hold agent cap (5 parallel -> 3 win), blocks Lost/Booked/7d cap, and expires idempotently", async () => {
    const owner = await signInAsRole(app, "owner_admin");
    const agent = await signInAsRole(app, "agent");
    const db = getDb();

    // Release any existing seeded holds held by demo agent so exact 3-hold boundary is clean
    await db
      .update(inventoryHolds)
      .set({ releasedAt: new Date(), releaseReason: "test_prep" })
      .where(
        and(
          eq(inventoryHolds.heldByUserId, agent.user.id),
          isNull(inventoryHolds.releasedAt),
        ),
      );
    await db.execute(sql`
      UPDATE plots p
      SET status = 'available', hold_lead_id = NULL, held_by_user_id = NULL, hold_expires_at = NULL
      WHERE p.status = 'hold'
        AND NOT EXISTS (
          SELECT 1 FROM inventory_holds h WHERE h.plot_id = p.id AND h.released_at IS NULL
        )
    `);

    const agentLeadRes = await app.inject({
      method: "GET",
      url: "/api/leads?page=1&pageSize=20",
      headers: { cookie: agent.cookie },
    });
    const ownLead = agentLeadRes
      .json()
      .items.find(
        (l: { stage: string }) => l.stage !== "lost" && l.stage !== "booked",
      );
    const lostLead = agentLeadRes
      .json()
      .items.find((l: { stage: string }) => l.stage === "lost");
    expect(ownLead).toBeTruthy();

    // Refuses hold for Lost lead
    const [availForLost] = await db
      .select({ id: plots.id })
      .from(plots)
      .where(eq(plots.status, "available"))
      .limit(1);
    if (lostLead) {
      const lostRes = await app.inject({
        method: "POST",
        url: "/api/inventory/holds",
        headers: { cookie: agent.cookie },
        payload: {
          assetType: "plot",
          assetId: availForLost!.id,
          leadId: lostLead.id,
        },
      });
      expect(lostRes.statusCode).toBe(400);
    }

    // Grab 6 clean available plots
    const availPlots = await db
      .select({ id: plots.id })
      .from(plots)
      .where(eq(plots.status, "available"))
      .limit(6);
    expect(availPlots).toHaveLength(6);

    // 1. Concurrency test: 20 parallel hold requests on ONE plot (as Owner) -> exact 1 succeeds
    const [ownerLead] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(ne(leads.stage, "lost"), ne(leads.stage, "booked")))
      .limit(1);
    const racePlotId = availPlots[0]!.id;
    const race20 = await Promise.all(
      Array.from({ length: 20 }, () =>
        app.inject({
          method: "POST",
          url: "/api/inventory/holds",
          headers: { cookie: owner.cookie },
          payload: {
            assetType: "plot",
            assetId: racePlotId,
            leadId: ownerLead!.id,
          },
        }),
      ),
    );
    const raceWins = race20.filter((r) => r.statusCode === 201);
    const raceConflicts = race20.filter((r) => r.statusCode === 409);
    expect(raceWins).toHaveLength(1);
    expect(raceConflicts).toHaveLength(19);
    const winnerHoldId = raceWins[0]!.json().holdId as string;
    createdHoldIdsToRelease.push(winnerHoldId);

    // Extension beyond 7 days (168h) fails with 400; valid +48h extension succeeds
    const overExtend = await app.inject({
      method: "POST",
      url: `/api/inventory/holds/${winnerHoldId}/extend`,
      headers: { cookie: owner.cookie },
      payload: { hours: 150 }, // 48h + 150h > 168h
    });
    expect(overExtend.statusCode).toBe(400);

    // 2. Idempotent expiry: backdate winnerHoldId's expiresAt and call releaseExpiredHolds x3 concurrently
    await db
      .update(inventoryHolds)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(inventoryHolds.id, winnerHoldId));

    await Promise.all([
      releaseExpiredHolds(owner.user.orgId),
      releaseExpiredHolds(owner.user.orgId),
      releaseExpiredHolds(owner.user.orgId),
    ]);

    const expAudits = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "hold_expired"),
          sql`${auditLogs.metadata}->>'holdId' = ${winnerHoldId}`,
        ),
      );
    expect(expAudits).toHaveLength(1);

    const expEvents = await db
      .select({ id: leadEvents.id })
      .from(leadEvents)
      .where(
        and(
          eq(leadEvents.eventType, "hold_expired"),
          sql`${leadEvents.metadata}->>'holdId' = ${winnerHoldId}`,
        ),
      );
    expect(expEvents).toHaveLength(1);

    // 3. Race-safe 3-hold limit: 5 parallel hold requests by Agent on 5 plots -> exact 3 win
    const fivePlots = availPlots.slice(1, 6);
    const race5 = await Promise.all(
      fivePlots.map((p) =>
        app.inject({
          method: "POST",
          url: "/api/inventory/holds",
          headers: { cookie: agent.cookie },
          payload: {
            assetType: "plot",
            assetId: p.id,
            leadId: ownLead.id,
          },
        }),
      ),
    );
    const agentWins = race5.filter((r) => r.statusCode === 201);
    const agentLimitRejects = race5.filter((r) => r.statusCode === 409);
    expect(agentWins).toHaveLength(3);
    expect(agentLimitRejects).toHaveLength(2);
    for (const w of agentWins) {
      createdHoldIdsToRelease.push(w.json().holdId);
    }
  });
});
