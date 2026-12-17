import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import {
  auditLogs,
  bookingInstallments,
  bookings,
  inventoryHolds,
  leadEvents,
  leads,
  parcels,
  payments,
  plots,
  projects,
  organizations,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { maybeRecordSimulatedCapiEventTx } from "../../integrations/capi/index.js";
import { safeTriggerAutomations } from "../../automation/index.js";
import { formatReraLineText } from "../documents/view-models.js";
import { maskEmail, maskPhone } from "../leads/masking.js";
import {
  buildMilestonesFromTemplate,
  computeBookingLedgerSummary,
  evaluateDiscountPolicy,
  getDateStringIST,
  validateScheduleMilestones,
} from "./pricing-schedule.js";
import {
  allocateNextBookingNumberTx,
  fetchBookingsWithRelations,
  getOrgBookingSettings,
} from "./repository.js";
import type { createBookingBodySchema, listBookingsQuerySchema } from "./schemas.js";

function assertBookingsReadAccess(user: AuthUserContext) {
  if (user.role === "marketing" || !user.orgId) {
    throw new AuthorizationError("Bookings are restricted for this role", 403);
  }
  return {
    orgId: user.orgId,
    ownerOnlyUserId: user.role === "agent" ? user.id : undefined,
    maskContacts: user.role === "agent",
  };
}

export function assertBookingsWriteAccess(user: AuthUserContext) {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Creating or recording bookings and payments is restricted to Owners and Managers",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

function formatReraLine(
  reraStatus: "registered" | "not_applicable",
  reraNumber: string | null,
): string {
  return reraStatus === "registered" && reraNumber
    ? `RERA Registered: ${reraNumber}`
    : "Not applicable (as declared by company)";
}

function buildBookingSummaryItem(
  row: Awaited<ReturnType<typeof fetchBookingsWithRelations>>["rows"][number],
  installments: (typeof bookingInstallments.$inferSelect)[],
  payRows: {
    payment: typeof payments.$inferSelect;
    recordedByName: string | null;
  }[],
  maskContacts: boolean,
  now: Date,
) {
  const b = row.booking;
  const ledger = computeBookingLedgerSummary({
    agreedPriceInr: b.agreedPriceInr,
    bookingStatus: b.status,
    installments: installments.map((inst) => ({
      id: inst.id,
      sortOrder: inst.sortOrder,
      milestoneName: inst.milestoneName,
      dueDate: inst.dueDate,
      amountInr: inst.amountInr,
    })),
    payments: payRows.map((p) => ({
      id: p.payment.id,
      amountInr: p.payment.amountInr,
      entryType: p.payment.entryType,
    })),
    now,
  });

  const unitLabel =
    b.assetType === "plot"
      ? `Plot ${row.plotNumber ?? "—"}`
      : `Parcel ${row.parcelCode ?? "—"}`;

  return {
    summary: {
      id: b.id,
      bookingNumber: b.bookingNumber,
      status: b.status,
      assetType: (b.assetType === "parcel" ? "parcel" : "plot") as "plot" | "parcel",
      projectId: b.projectId,
      projectName: row.projectName,
      unitId: b.assetType === "plot" ? b.plotId : b.parcelId,
      unitLabel,
      leadId: b.leadId,
      leadName: row.leadName,
      leadPhone: maskContacts
        ? row.contactPhone
          ? maskPhone(row.contactPhone)
          : null
        : row.contactPhone,
      leadEmail: maskContacts
        ? row.contactEmail
          ? maskEmail(row.contactEmail)
          : null
        : row.contactEmail,
      ownerId: row.leadOwnerId,
      ownerName: row.ownerName,
      basePriceInr: b.basePriceInr,
      discountInr: b.discountInr,
      agreedPriceInr: b.agreedPriceInr,
      tokenAmountInr: b.tokenAmountInr,
      collectedInr: ledger.collectedInr,
      reversedInr: ledger.reversedInr,
      netPaidInr: ledger.netPaidInr,
      outstandingInr: ledger.outstandingInr,
      overdueInr: ledger.overdueInr,
      nextDueDate: ledger.nextDueDate,
      nextDueAmountInr: ledger.nextDueAmountInr,
      isOverdue: b.status === "confirmed" && ledger.overdueInr > 0,
      bookedAt: b.bookedAt.toISOString(),
    },
    ledger,
  };
}

export async function getBookingSettingsService(user: AuthUserContext) {
  const { orgId } = assertBookingsReadAccess(user);
  const cfg = await getOrgBookingSettings(orgId);
  return {
    bookingNumberPrefix: cfg.bookingNumberPrefix,
    managerDiscountCapBps: cfg.managerDiscountCapBps,
    costSheetValidityDays: cfg.costSheetValidityDays,
    scheduleTemplatesNote: "editable templates — no tax or statutory computation",
    scheduleTemplates: cfg.scheduleTemplates.map((t) => ({
      ...t,
      milestones: [...t.milestones],
    })),
    bookingAckTerms: cfg.bookingAckTerms,
    allowedPaymentModes: ["upi", "neft_rtgs", "cheque", "card", "other"] as const,
    excludedModesNotice: "Cash payments are not permitted.",
  };
}

export async function listBookingsService(
  user: AuthUserContext,
  query: z.infer<typeof listBookingsQuerySchema>,
) {
  const { orgId, ownerOnlyUserId, maskContacts } = assertBookingsReadAccess(user);
  const now = new Date();
  const serverDateIST = getDateStringIST(now);
  const data = await fetchBookingsWithRelations(orgId, { ownerOnlyUserId });

  const enriched = data.rows.map((r) =>
    buildBookingSummaryItem(
      r,
      data.installmentsByBooking.get(r.booking.id) ?? [],
      data.paymentsByBooking.get(r.booking.id) ?? [],
      maskContacts,
      now,
    ).summary,
  );

  let confirmedCount = 0;
  let overdueCount = 0;
  let totalBookedValueInr = 0;
  let totalCollectedInr = 0;
  let totalOutstandingInr = 0;
  let totalOverdueInr = 0;

  for (const item of enriched) {
    if (item.status === "confirmed") {
      confirmedCount += 1;
      totalBookedValueInr += item.agreedPriceInr;
      totalCollectedInr += item.netPaidInr;
      totalOutstandingInr += item.outstandingInr;
      totalOverdueInr += item.overdueInr;
      if (item.isOverdue) {
        overdueCount += 1;
      }
    }
  }

  const qLower = query.q?.toLowerCase();
  const filtered = enriched.filter((item) => {
    if (query.status && item.status !== query.status) return false;
    if (query.projectId && item.projectId !== query.projectId) return false;
    if (query.leadId && item.leadId !== query.leadId) return false;
    if (query.overdue !== undefined && item.isOverdue !== query.overdue) return false;
    const bookedIST = getDateStringIST(new Date(item.bookedAt));
    if (query.dateFrom && bookedIST < query.dateFrom) return false;
    if (query.dateTo && bookedIST > query.dateTo) return false;
    if (qLower) {
      const matches =
        item.bookingNumber.toLowerCase().includes(qLower) ||
        item.leadName.toLowerCase().includes(qLower) ||
        item.unitLabel.toLowerCase().includes(qLower) ||
        item.projectName.toLowerCase().includes(qLower);
      if (!matches) return false;
    }
    return true;
  });

  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize);

  return {
    role: user.role,
    serverDateIST,
    page: query.page,
    pageSize: query.pageSize,
    total: filtered.length,
    kpis: {
      confirmedCount,
      overdueCount,
      totalBookedValueInr,
      totalCollectedInr,
      totalOutstandingInr,
      totalOverdueInr,
    },
    items,
  };
}

export async function getBookingDetailService(
  user: AuthUserContext,
  bookingId: string,
  options?: { replayed?: boolean },
) {
  const { orgId, ownerOnlyUserId, maskContacts } = assertBookingsReadAccess(user);
  const now = new Date();
  const data = await fetchBookingsWithRelations(orgId, { bookingId });
  const row = data.rows[0];
  if (!row) {
    throw new AuthorizationError("Booking not found", 404);
  }
  if (ownerOnlyUserId && row.leadOwnerId !== ownerOnlyUserId) {
    throw new AuthorizationError("Booking not found", 404);
  }

  const insts = data.installmentsByBooking.get(bookingId) ?? [];
  const payRows = data.paymentsByBooking.get(bookingId) ?? [];
  const docRows = data.docsByBooking.get(bookingId) ?? [];

  const { summary, ledger } = buildBookingSummaryItem(
    row,
    insts,
    payRows,
    maskContacts,
    now,
  );

  const reversedTargetIds = new Set(
    payRows
      .map((p) => p.payment.reversesPaymentId)
      .filter((id): id is string => Boolean(id)),
  );

  return {
    role: user.role,
    serverDateIST: ledger.asOfDateIST,
    ...(options?.replayed ? { replayed: true } : {}),
    booking: {
      ...summary,
      discountReason: row.booking.discountReason,
      scheduleTemplate: row.booking.scheduleTemplate,
      reraLine: formatReraLine(row.reraStatus, row.reraNumber),
      projectCity: row.projectCity,
      projectLocality: row.projectLocality,
      unitAreaSqft:
        row.booking.assetType === "plot"
          ? (row.plotAreaSqft ?? 0)
          : (row.parcelAreaSqft ?? 0),
      unitFacing: row.booking.assetType === "plot" ? row.plotFacing : null,
      unitRatePerSqft:
        row.booking.assetType === "plot"
          ? (row.plotRatePerSqft ?? 0)
          : (row.parcelRatePerSqft ?? 0),
      cancelledAt: row.booking.cancelledAt?.toISOString() ?? null,
      cancelledByName: row.booking.cancelledById
        ? (data.userNamesById.get(row.booking.cancelledById) ?? null)
        : null,
      cancelReason: row.booking.cancelReason,
      bookedByName: row.booking.bookedById
        ? (data.userNamesById.get(row.booking.bookedById) ?? null)
        : null,
      refundNotice:
        "Refund calculations and disbursements are handled offline outside this CRM and are out of scope.",
    },
    installments: ledger.installments,
    payments: payRows.map(({ payment: p, recordedByName }) => ({
      id: p.id,
      installmentId: p.installmentId,
      entryType: p.entryType,
      reversesPaymentId: p.reversesPaymentId,
      isReversed: reversedTargetIds.has(p.id),
      amountInr: p.amountInr,
      paymentMode: p.paymentMode,
      referenceNo: p.referenceNo,
      reason: p.reason,
      paidAt: p.paidAt.toISOString(),
      recordedById: p.recordedById,
      recordedByName,
      createdAt: p.createdAt.toISOString(),
    })),
    documents: docRows.map(({ doc, generatedByName }) => ({
      id: doc.id,
      documentNumber: doc.documentNumber,
      documentType: doc.documentType,
      title: doc.title,
      isSample: doc.isSample,
      generatedAt: doc.generatedAt.toISOString(),
      generatedByName,
    })),
  };
}

function hashIdempotencyPayload(input: z.infer<typeof createBookingBodySchema>): string {
  const canonical = JSON.stringify({
    assetType: input.assetType,
    assetId: input.assetId,
    leadId: input.leadId,
    discountInr: input.discountInr,
    discountReason: input.discountReason?.trim() ?? null,
    scheduleTemplate: input.scheduleTemplate,
    tokenAmountInr: input.tokenAmountInr ?? null,
    milestones:
      input.milestones?.map((m) => ({
        milestoneName: m.milestoneName.trim(),
        dueDate: m.dueDate,
        amountInr: m.amountInr,
      })) ?? null,
    tokenPayment: input.tokenPayment
      ? {
          paymentMode: input.tokenPayment.paymentMode,
          referenceNo: input.tokenPayment.referenceNo.trim(),
          paidAt: input.tokenPayment.paidAt ?? null,
        }
      : null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function createBookingService(
  user: AuthUserContext,
  rawBody: z.infer<typeof createBookingBodySchema>,
  headerIdempotencyKey: string | undefined,
  ipAddress: string | null,
) {
  const orgId = assertBookingsWriteAccess(user);
  const idempotencyKey = (headerIdempotencyKey ?? rawBody.idempotencyKey)?.trim() || null;
  if (idempotencyKey && idempotencyKey.length > 128) {
    throw new AuthorizationError("Idempotency-Key must be at most 128 characters", 400);
  }
  const idempotencyHash = idempotencyKey ? hashIdempotencyPayload(rawBody) : null;
  const now = new Date();
  const todayIST = getDateStringIST(now);
  const db = getDb();

  let outcome:
    | { status: "replayed"; bookingId: string }
    | { status: "created"; bookingId: string };

  try {
    outcome = await db.transaction(async (tx) => {
      if (idempotencyKey) {
        const [existingIdem] = await tx
          .select({
            id: bookings.id,
            idempotencyHash: bookings.idempotencyHash,
          })
          .from(bookings)
          .where(
            and(
              eq(bookings.orgId, orgId),
              eq(bookings.bookedById, user.id),
              eq(bookings.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);

        if (existingIdem) {
          if (existingIdem.idempotencyHash !== idempotencyHash) {
            throw new AuthorizationError(
              "Idempotency-Key was already used with a different booking payload",
              409,
            );
          }
          return { status: "replayed", bookingId: existingIdem.id };
        }
      }

      let projectId: string;
      let basePriceInr: number;
      let assetStatus: "available" | "hold" | "booked" | "sold";
      let unitLabel: string;

      if (rawBody.assetType === "plot") {
        const [lockedPlot] = await tx
          .select()
          .from(plots)
          .where(and(eq(plots.id, rawBody.assetId), eq(plots.orgId, orgId)))
          .for("update");

        if (!lockedPlot) {
          throw new AuthorizationError("Plot not found", 404);
        }
        projectId = lockedPlot.projectId;
        basePriceInr = lockedPlot.totalPriceInr;
        assetStatus = lockedPlot.status;
        unitLabel = `Plot ${lockedPlot.plotNumber}`;
      } else {
        const [lockedParcel] = await tx
          .select()
          .from(parcels)
          .where(and(eq(parcels.id, rawBody.assetId), eq(parcels.orgId, orgId)))
          .for("update");

        if (!lockedParcel) {
          throw new AuthorizationError("Parcel not found", 404);
        }
        projectId = lockedParcel.projectId;
        basePriceInr = lockedParcel.totalPriceInr;
        assetStatus = lockedParcel.status;
        unitLabel = `Parcel ${lockedParcel.parcelCode}`;
      }

      const [projectRow] = await tx
        .select()
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)))
        .limit(1);

      if (!projectRow) {
        throw new AuthorizationError("Project not found", 404);
      }

      if (
        projectRow.reraStatus === "registered" &&
        (!projectRow.reraNumber || !projectRow.reraNumber.trim())
      ) {
        throw new AuthorizationError(
          "Cannot create booking for a RERA-registered project without a RERA number",
          400,
        );
      }

      const [leadRow] = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.id, rawBody.leadId), eq(leads.orgId, orgId)))
        .for("update");

      if (!leadRow) {
        throw new AuthorizationError("Lead not found", 404);
      }
      if (leadRow.stage === "lost" || leadRow.status === "lost") {
        throw new AuthorizationError("Cannot book a unit for a Lost lead", 400);
      }

      if (assetStatus === "booked" || assetStatus === "sold") {
        throw new AuthorizationError(`${unitLabel} is already ${assetStatus}`, 409);
      }

      // Check active holds on this unit inside the lock
      const holdWhere =
        rawBody.assetType === "plot"
          ? and(
              eq(inventoryHolds.plotId, rawBody.assetId),
              isNull(inventoryHolds.releasedAt),
            )
          : and(
              eq(inventoryHolds.parcelId, rawBody.assetId),
              isNull(inventoryHolds.releasedAt),
            );
      const [activeHold] = await tx
        .select()
        .from(inventoryHolds)
        .where(holdWhere)
        .for("update");

      let convertedHoldId: string | null = null;
      if (activeHold) {
        if (activeHold.expiresAt <= now) {
          await tx
            .update(inventoryHolds)
            .set({ releasedAt: now, releaseReason: "expired" })
            .where(eq(inventoryHolds.id, activeHold.id));
        } else if (activeHold.leadId !== leadRow.id) {
          throw new AuthorizationError(
            `${unitLabel} is currently held for another lead`,
            409,
          );
        } else {
          convertedHoldId = activeHold.id;
          await tx
            .update(inventoryHolds)
            .set({ releasedAt: now, releaseReason: "converted" })
            .where(eq(inventoryHolds.id, activeHold.id));
        }
      } else if (assetStatus === "hold") {
        throw new AuthorizationError(`${unitLabel} is currently on hold`, 409);
      }

      const cfg = await getOrgBookingSettings(orgId, tx);
      const [orgSnapshot] = await tx
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, orgId))
        .limit(1);
      const reraLineSnapshot = formatReraLineText(
        projectRow.reraStatus,
        projectRow.reraNumber,
        projectRow.reraDeclaration,
      );
      const termsHashSnapshot = createHash("sha256")
        .update(JSON.stringify(cfg.bookingAckTerms))
        .digest("hex");
      const { agreedPriceInr } = evaluateDiscountPolicy({
        basePriceInr,
        discountInr: rawBody.discountInr,
        discountReason: rawBody.discountReason,
        role: user.role,
        managerCapBps: cfg.managerDiscountCapBps,
      });

      const milestones =
        rawBody.milestones && rawBody.milestones.length > 0
          ? validateScheduleMilestones(
              agreedPriceInr,
              rawBody.milestones,
              rawBody.tokenAmountInr,
            )
          : rawBody.scheduleTemplate === "custom"
            ? (() => {
                throw new AuthorizationError(
                  "Custom schedule requires explicit milestones",
                  400,
                );
              })()
            : buildMilestonesFromTemplate(
                agreedPriceInr,
                rawBody.scheduleTemplate,
                todayIST,
                rawBody.tokenAmountInr,
              );

      const resolvedTokenInr = milestones[0]!.amountInr;
      const bookingNumber = await allocateNextBookingNumberTx(
        tx,
        orgId,
        cfg.bookingNumberPrefix,
        now,
      );

      const [insertedBooking] = await tx
        .insert(bookings)
        .values({
          orgId,
          leadId: leadRow.id,
          projectId,
          assetType: rawBody.assetType,
          plotId: rawBody.assetType === "plot" ? rawBody.assetId : null,
          parcelId: rawBody.assetType === "parcel" ? rawBody.assetId : null,
          bookedById: user.id,
          bookingNumber,
          companyNameSnapshot: orgSnapshot?.name ?? "Royal Infra Realty",
          reraLineSnapshot,
          termsVersionSnapshot: `terms-${termsHashSnapshot.slice(0, 12)}`,
          termsHashSnapshot,
          termsNoticeSnapshot: cfg.bookingAckTerms.notice,
          termsClausesSnapshot: cfg.bookingAckTerms.clauses,
          basePriceInr,
          discountInr: rawBody.discountInr,
          discountReason:
            rawBody.discountInr > 0 ? rawBody.discountReason?.trim() ?? null : null,
          agreedPriceInr,
          tokenAmountInr: resolvedTokenInr,
          scheduleTemplate: rawBody.scheduleTemplate,
          status: "confirmed",
          bookedAt: now,
          idempotencyKey,
          idempotencyHash,
        })
        .returning({ id: bookings.id });

      const bookingId = insertedBooking!.id;

      const insertedInsts = await tx
        .insert(bookingInstallments)
        .values(
          milestones.map((m, idx) => ({
            orgId,
            bookingId,
            sortOrder: idx + 1,
            milestoneName: m.milestoneName,
            dueDate: m.dueDate,
            amountInr: m.amountInr,
          })),
        )
        .returning({ id: bookingInstallments.id });

      if (rawBody.tokenPayment) {
        await tx.insert(payments).values({
          orgId,
          bookingId,
          installmentId: insertedInsts[0]?.id ?? null,
          entryType: "payment",
          reversesPaymentId: null,
          amountInr: resolvedTokenInr,
          paymentMode: rawBody.tokenPayment.paymentMode,
          referenceNo: rawBody.tokenPayment.referenceNo.trim(),
          reason: null,
          paidAt: rawBody.tokenPayment.paidAt
            ? new Date(rawBody.tokenPayment.paidAt)
            : now,
          recordedById: user.id,
        });
      }

      if (rawBody.assetType === "plot") {
        await tx
          .update(plots)
          .set({
            status: "booked",
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
            updatedAt: now,
          })
          .where(eq(plots.id, rawBody.assetId));
      } else {
        await tx
          .update(parcels)
          .set({
            status: "booked",
            holdLeadId: null,
            heldByUserId: null,
            holdExpiresAt: null,
            updatedAt: now,
          })
          .where(eq(parcels.id, rawBody.assetId));
      }

      await tx
        .update(leads)
        .set({
          stage: "booked",
          status: "won",
          bookingDetailsPending: false,
          lastActivityAt: now,
          updatedAt: now,
        })
        .where(eq(leads.id, leadRow.id));

      await maybeRecordSimulatedCapiEventTx(tx, {
        orgId,
        leadId: leadRow.id,
        stage: "booked",
      });

      await tx.insert(leadEvents).values({
        orgId,
        leadId: leadRow.id,
        actorId: user.id,
        eventType: "booking_created",
        summary: `Booked ${unitLabel} (${bookingNumber}) at ₹${agreedPriceInr.toLocaleString("en-IN")}`,
        metadata: {
          bookingId,
          bookingNumber,
          assetType: rawBody.assetType,
          assetId: rawBody.assetId,
          convertedHoldId,
        },
      });

      await tx.insert(auditLogs).values({
        orgId,
        actorUserId: user.id,
        actorRole: user.role,
        action: "booking_created",
        targetType: "booking",
        targetId: bookingId,
        reason: rawBody.discountReason?.trim() ?? null,
        ipAddress,
        metadata: {
          bookingNumber,
          assetType: rawBody.assetType,
          assetId: rawBody.assetId,
          leadId: leadRow.id,
          agreedPriceInr,
          convertedHoldId,
        },
      });

      return { status: "created", bookingId };
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      throw err;
    }
    const pgCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    const constraint =
      typeof err === "object" && err !== null && "constraint" in err
        ? String((err as { constraint?: unknown }).constraint)
        : "";
    if (pgCode === "23505") {
      if (constraint === "bookings_idempotency_uidx" && idempotencyKey) {
        const [winner] = await db
          .select({ id: bookings.id, idempotencyHash: bookings.idempotencyHash })
          .from(bookings)
          .where(
            and(
              eq(bookings.orgId, orgId),
              eq(bookings.bookedById, user.id),
              eq(bookings.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);
        if (winner) {
          if (winner.idempotencyHash !== idempotencyHash) {
            throw new AuthorizationError(
              "Idempotency-Key was already used with a different booking payload",
              409,
            );
          }
          const replayed = await getBookingDetailService(user, winner.id, {
            replayed: true,
          });
          return { statusCode: 200 as const, detail: replayed };
        }
      }
      throw new AuthorizationError("Unit is already booked", 409);
    }
    throw err;
  }

  if (outcome.status === "created") {
    await safeTriggerAutomations({
      orgId,
      trigger: "stage_changed",
      leadId: rawBody.leadId,
      stageTo: "booked",
    });
  }

  const detail = await getBookingDetailService(user, outcome.bookingId, {
    replayed: outcome.status === "replayed",
  });
  return {
    statusCode: outcome.status === "replayed" ? (200 as const) : (201 as const),
    detail,
  };
}
