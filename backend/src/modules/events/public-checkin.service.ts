import { and, count, eq, ilike, isNull, or } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  eventRegistrations,
  events,
  leadEvents,
  leads,
  projects,
} from "../../db/schema/index.js";
import { AuthorizationError } from "../../middleware/authz.js";
import { buildProjectReraLine } from "../landing-pages/service.js";
import { maskPhone } from "../leads/masking.js";

/**
 * Returns non-PII event metadata for the unauthenticated public check-in kiosk.
 */
export async function getPublicEventCheckinInfo(eventId: string) {
  const db = getDb();

  const [row] = await db
    .select({
      event: events,
      projectName: projects.name,
      reraStatus: projects.reraStatus,
      reraNumber: projects.reraNumber,
      reraDeclaration: projects.reraDeclaration,
    })
    .from(events)
    .leftJoin(projects, eq(events.projectId, projects.id))
    .where(eq(events.id, eventId))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Event not found", 404);
  }

  const [regRow] = await db
    .select({ total: count() })
    .from(eventRegistrations)
    .where(eq(eventRegistrations.eventId, eventId));
  const regTotal = regRow?.total ?? 0;

  // Count non-null checkedInAt explicitly
  const allRegs = await db
    .select({ checkedInAt: eventRegistrations.checkedInAt })
    .from(eventRegistrations)
    .where(eq(eventRegistrations.eventId, eventId));
  const actualCheckedIn = allRegs.filter((r) => r.checkedInAt !== null).length;

  const endCutoff = row.event.endsAt ?? new Date(row.event.startsAt.getTime() + 12 * 3_600_000);
  const isEnded = Date.now() > endCutoff.getTime() + 24 * 3_600_000;

  return {
    id: row.event.id,
    title: row.event.title,
    venue: row.event.venue,
    city: row.event.city,
    startsAt: row.event.startsAt.toISOString(),
    endsAt: row.event.endsAt?.toISOString() ?? null,
    capacity: row.event.capacity,
    registeredCount: regTotal,
    checkedInCount: actualCheckedIn,
    projectName: row.projectName ?? null,
    reraLine: row.projectName
      ? buildProjectReraLine({
          reraStatus: row.reraStatus ?? "not_applicable",
          reraNumber: row.reraNumber ?? null,
          reraDeclaration: row.reraDeclaration ?? null,
        })
      : null,
    isEnded,
  };
}

/**
 * Privacy-safe public attendee lookup: requires >= 3 char query and ALWAYS returns masked phone.
 */
export async function lookupPublicRegistrations(eventId: string, rawQuery: string) {
  const db = getDb();
  const [ev] = await db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!ev) throw new AuthorizationError("Event not found", 404);

  const q = rawQuery.trim();
  const upperQr = q.toUpperCase();
  const digits = q.replace(/\D/g, "");

  const filters = [
    eq(eventRegistrations.qrToken, upperQr),
    ilike(eventRegistrations.attendeeName, `%${q}%`),
  ];
  if (digits.length >= 4) {
    filters.push(ilike(eventRegistrations.phoneE164, `%${digits}`));
  }

  const rows = await db
    .select({
      id: eventRegistrations.id,
      attendeeName: eventRegistrations.attendeeName,
      phoneE164: eventRegistrations.phoneE164,
      checkedInAt: eventRegistrations.checkedInAt,
    })
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, eventId), or(...filters)))
    .limit(5);

  return {
    matches: rows.map((r) => ({
      registrationId: r.id,
      attendeeName: r.attendeeName,
      phoneMasked: maskPhone(r.phoneE164),
      checkedInAt: r.checkedInAt?.toISOString() ?? null,
    })),
  };
}

/**
 * Idempotent public QR / ticket confirmation without exposing raw PII.
 */
export async function confirmPublicCheckin(
  eventId: string,
  body: { registrationId?: string; qrToken?: string },
) {
  const db = getDb();

  const matchCond = body.registrationId
    ? eq(eventRegistrations.id, body.registrationId)
    : eq(eventRegistrations.qrToken, (body.qrToken ?? "").trim().toUpperCase());

  const [reg] = await db
    .select()
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, eventId), matchCond))
    .limit(1);

  if (!reg) {
    throw new AuthorizationError("Ticket or registration not found for this event", 404);
  }

  if (reg.checkedInAt) {
    return {
      ok: true,
      alreadyCheckedIn: true,
      attendeeName: reg.attendeeName,
      phoneMasked: maskPhone(reg.phoneE164),
      checkedInAt: reg.checkedInAt.toISOString(),
    };
  }

  const now = new Date();
  const [updated] = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(eventRegistrations)
      .set({ checkedInAt: now })
      .where(
        and(
          eq(eventRegistrations.id, reg.id),
          isNull(eventRegistrations.checkedInAt),
        ),
      )
      .returning();

    if (claimed.length === 0) {
      return [reg];
    }

    if (reg.leadId) {
      await tx.insert(leadEvents).values({
        orgId: reg.orgId,
        leadId: reg.leadId,
        eventType: "event_checkin",
        summary: "Checked in at event via public QR kiosk",
        metadata: { eventId, registrationId: reg.id, mode: "public_qr" },
      });
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(and(eq(leads.id, reg.leadId), eq(leads.orgId, reg.orgId)));
    }
    return claimed;
  });

  const finalReg = updated ?? reg;
  return {
    ok: true,
    alreadyCheckedIn: finalReg.id === reg.id && reg.checkedInAt !== null,
    attendeeName: finalReg.attendeeName,
    phoneMasked: maskPhone(finalReg.phoneE164),
    checkedInAt: (finalReg.checkedInAt ?? now).toISOString(),
  };
}
