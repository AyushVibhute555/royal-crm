import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import {
  auditLogs,
  bookings,
  leadEvents,
  leads,
  parcels,
  payments,
  plots,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import type {
  cancelBookingBodySchema,
  recordPaymentBodySchema,
  reversePaymentBodySchema,
} from "./schemas.js";
import { assertBookingsWriteAccess, getBookingDetailService } from "./service.js";

function assertOwnerOnlyAccess(user: AuthUserContext, actionLabel: string) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      `${actionLabel} is restricted to Owner / Admin`,
      403,
    );
  }
  return user.orgId;
}

export async function recordPaymentService(
  user: AuthUserContext,
  bookingId: string,
  body: z.infer<typeof recordPaymentBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertBookingsWriteAccess(user);
  const db = getDb();
  const now = new Date();

  await db.transaction(async (tx) => {
    const [lockedBooking] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.orgId, orgId)))
      .for("update");

    if (!lockedBooking) {
      throw new AuthorizationError("Booking not found", 404);
    }
    if (lockedBooking.status === "cancelled") {
      throw new AuthorizationError(
        "Cannot record payment on a cancelled booking",
        400,
      );
    }

    const existingPayments = await tx
      .select({ amountInr: payments.amountInr })
      .from(payments)
      .where(eq(payments.bookingId, bookingId));

    const netPaid = existingPayments.reduce((sum, p) => sum + p.amountInr, 0);
    if (netPaid + body.amountInr > lockedBooking.agreedPriceInr) {
      const remaining = Math.max(0, lockedBooking.agreedPriceInr - netPaid);
      throw new AuthorizationError(
        `Payment exceeds remaining balance (max ₹${remaining.toLocaleString("en-IN")})`,
        400,
      );
    }

    const [inserted] = await tx
      .insert(payments)
      .values({
        orgId,
        bookingId,
        installmentId: body.installmentId ?? null,
        entryType: "payment",
        reversesPaymentId: null,
        amountInr: body.amountInr,
        paymentMode: body.paymentMode,
        referenceNo: body.referenceNo.trim(),
        reason: null,
        paidAt: body.paidAt ? new Date(body.paidAt) : now,
        recordedById: user.id,
      })
      .returning({ id: payments.id });

    await tx.insert(leadEvents).values({
      orgId,
      leadId: lockedBooking.leadId,
      actorId: user.id,
      eventType: "payment_recorded",
      summary: `Payment of ₹${body.amountInr.toLocaleString("en-IN")} (${body.paymentMode.toUpperCase()}) recorded for ${lockedBooking.bookingNumber}`,
      metadata: {
        bookingId,
        paymentId: inserted!.id,
        amountInr: body.amountInr,
        paymentMode: body.paymentMode,
        referenceNo: body.referenceNo.trim(),
      },
    });

    await tx.insert(auditLogs).values({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "payment_recorded",
      targetType: "payment",
      targetId: inserted!.id,
      ipAddress,
      metadata: {
        bookingId,
        bookingNumber: lockedBooking.bookingNumber,
        amountInr: body.amountInr,
        paymentMode: body.paymentMode,
        referenceNo: body.referenceNo.trim(),
      },
    });
  });

  return getBookingDetailService(user, bookingId);
}

export async function reversePaymentService(
  user: AuthUserContext,
  bookingId: string,
  paymentId: string,
  body: z.infer<typeof reversePaymentBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertOwnerOnlyAccess(user, "Payment reversal");
  const db = getDb();
  const now = new Date();
  const cleanReason = body.reason.trim();

  try {
    await db.transaction(async (tx) => {
      const [lockedBooking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.orgId, orgId)))
        .for("update");

      if (!lockedBooking) {
        throw new AuthorizationError("Booking not found", 404);
      }

      const [targetPayment] = await tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.id, paymentId),
            eq(payments.bookingId, bookingId),
            eq(payments.orgId, orgId),
          ),
        )
        .limit(1);

      if (!targetPayment) {
        throw new AuthorizationError("Payment entry not found", 404);
      }

      if (targetPayment.entryType !== "payment" || targetPayment.amountInr <= 0) {
        throw new AuthorizationError(
          "A reversal entry cannot itself be reversed",
          400,
        );
      }

      const [alreadyReversed] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.reversesPaymentId, targetPayment.id))
        .limit(1);

      if (alreadyReversed) {
        throw new AuthorizationError("This payment has already been reversed", 409);
      }

      const [reversalRow] = await tx
        .insert(payments)
        .values({
          orgId,
          bookingId,
          installmentId: targetPayment.installmentId,
          entryType: "reversal",
          reversesPaymentId: targetPayment.id,
          amountInr: -targetPayment.amountInr,
          paymentMode: targetPayment.paymentMode,
          referenceNo: targetPayment.referenceNo,
          reason: cleanReason,
          paidAt: now,
          recordedById: user.id,
        })
        .returning({ id: payments.id });

      await tx.insert(leadEvents).values({
        orgId,
        leadId: lockedBooking.leadId,
        actorId: user.id,
        eventType: "payment_reversed",
        summary: `Reversed payment of ₹${targetPayment.amountInr.toLocaleString("en-IN")} on ${lockedBooking.bookingNumber}: ${cleanReason}`,
        metadata: {
          bookingId,
          reversesPaymentId: targetPayment.id,
          reversalPaymentId: reversalRow!.id,
          amountInr: -targetPayment.amountInr,
          reason: cleanReason,
        },
      });

      await tx.insert(auditLogs).values({
        orgId,
        actorUserId: user.id,
        actorRole: user.role,
        action: "payment_reversed",
        targetType: "payment",
        targetId: reversalRow!.id,
        reason: cleanReason,
        ipAddress,
        metadata: {
          bookingId,
          bookingNumber: lockedBooking.bookingNumber,
          reversesPaymentId: targetPayment.id,
          amountInr: -targetPayment.amountInr,
        },
      });
    });
  } catch (err) {
    const pgCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (pgCode === "23505") {
      throw new AuthorizationError("This payment has already been reversed", 409);
    }
    throw err;
  }

  return getBookingDetailService(user, bookingId);
}

export async function cancelBookingService(
  user: AuthUserContext,
  bookingId: string,
  body: z.infer<typeof cancelBookingBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertOwnerOnlyAccess(user, "Booking cancellation");
  const db = getDb();
  const now = new Date();
  const cleanReason = body.reason.trim();

  await db.transaction(async (tx) => {
    const [lockedBooking] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.orgId, orgId)))
      .for("update");

    if (!lockedBooking) {
      throw new AuthorizationError("Booking not found", 404);
    }
    if (lockedBooking.status === "cancelled") {
      throw new AuthorizationError("Booking is already cancelled", 409);
    }

    await tx
      .update(bookings)
      .set({
        status: "cancelled",
        cancelledAt: now,
        cancelledById: user.id,
        cancelReason: cleanReason,
      })
      .where(eq(bookings.id, bookingId));

    if (lockedBooking.assetType === "plot" && lockedBooking.plotId) {
      await tx
        .update(plots)
        .set({
          status: "available",
          holdLeadId: null,
          heldByUserId: null,
          holdExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(plots.id, lockedBooking.plotId));
    } else if (lockedBooking.assetType === "parcel" && lockedBooking.parcelId) {
      await tx
        .update(parcels)
        .set({
          status: "available",
          holdLeadId: null,
          heldByUserId: null,
          holdExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(parcels.id, lockedBooking.parcelId));
    }

    await tx
      .update(leads)
      .set({
        stage: "negotiation",
        status: "active",
        bookingDetailsPending: false,
        lastActivityAt: now,
        updatedAt: now,
      })
      .where(eq(leads.id, lockedBooking.leadId));

    // Payments remain strictly untouched in the ledger (refunds are out of scope).
    await tx.insert(leadEvents).values({
      orgId,
      leadId: lockedBooking.leadId,
      actorId: user.id,
      eventType: "booking_cancelled",
      summary: `Booking ${lockedBooking.bookingNumber} cancelled (${cleanReason}); unit returned to Available, lead moved to Negotiation`,
      metadata: {
        bookingId,
        bookingNumber: lockedBooking.bookingNumber,
        reason: cleanReason,
      },
    });

    await tx.insert(auditLogs).values({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "booking_cancelled",
      targetType: "booking",
      targetId: bookingId,
      reason: cleanReason,
      ipAddress,
      metadata: {
        bookingNumber: lockedBooking.bookingNumber,
        leadId: lockedBooking.leadId,
        assetType: lockedBooking.assetType,
        plotId: lockedBooking.plotId,
        parcelId: lockedBooking.parcelId,
      },
    });
  });

  return getBookingDetailService(user, bookingId);
}
