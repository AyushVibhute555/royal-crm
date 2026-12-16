import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Database } from "../../db/client.js";
import {
  bookingInstallments,
  bookings,
  bookingSequences,
  contacts,
  documents,
  leads,
  parcels,
  payments,
  plots,
  projects,
  settings,
  users,
} from "../../db/schema/index.js";
import {
  DEFAULT_BOOKING_ACK_TERMS,
  DEFAULT_SCHEDULE_TEMPLATES,
  formatBookingNumber,
  getDateStringIST,
} from "./pricing-schedule.js";

export interface OrgBookingSettings {
  bookingNumberPrefix: string;
  managerDiscountCapBps: number;
  costSheetValidityDays: number;
  scheduleTemplates: typeof DEFAULT_SCHEDULE_TEMPLATES;
  bookingAckTerms: typeof DEFAULT_BOOKING_ACK_TERMS;
}

export async function getOrgBookingSettings(
  orgId: string,
  dbClient: Pick<Database, "select"> = getDb(),
): Promise<OrgBookingSettings> {
  const rows = await dbClient
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(eq(settings.orgId, orgId));

  const getObj = (key: string) => {
    const found = rows.find((r) => r.key === key)?.value;
    return found && typeof found === "object"
      ? (found as Record<string, unknown>)
      : null;
  };

  const prefixVal = getObj("booking_number_prefix")?.prefix;
  const bpsVal = getObj("max_discount_bps_manager")?.bps;
  const validityVal = getObj("cost_sheet_validity_days")?.days;
  const ackTermsVal = getObj("booking_ack_terms");

  return {
    bookingNumberPrefix:
      typeof prefixVal === "string" && prefixVal.trim().length > 0
        ? prefixVal.trim().toUpperCase()
        : "RIR",
    managerDiscountCapBps:
      typeof bpsVal === "number" && Number.isInteger(bpsVal) && bpsVal >= 0
        ? bpsVal
        : 200,
    costSheetValidityDays:
      typeof validityVal === "number" && Number.isInteger(validityVal) && validityVal >= 1
        ? validityVal
        : 7,
    scheduleTemplates: DEFAULT_SCHEDULE_TEMPLATES,
    bookingAckTerms:
      ackTermsVal &&
      typeof ackTermsVal.notice === "string" &&
      Array.isArray(ackTermsVal.clauses)
        ? {
            isTemplate: true,
            notice: ackTermsVal.notice,
            clauses: ackTermsVal.clauses.filter(
              (c): c is string => typeof c === "string",
            ),
          }
        : DEFAULT_BOOKING_ACK_TERMS,
  };
}

export async function allocateNextBookingNumberTx(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  orgId: string,
  prefix: string,
  now: Date = new Date(),
): Promise<string> {
  const fiscalYear = Number(getDateStringIST(now).slice(0, 4));
  const [seqRow] = await tx
    .insert(bookingSequences)
    .values({ orgId, fiscalYear, lastSeq: 1 })
    .onConflictDoUpdate({
      target: [bookingSequences.orgId, bookingSequences.fiscalYear],
      set: { lastSeq: sql`${bookingSequences.lastSeq} + 1` },
    })
    .returning({ lastSeq: bookingSequences.lastSeq });

  return formatBookingNumber(prefix, fiscalYear, seqRow!.lastSeq);
}

export async function fetchBookingsWithRelations(
  orgId: string,
  filters: {
    ownerOnlyUserId?: string;
    bookingId?: string;
  },
) {
  const db = getDb();
  const baseQuery = db
    .select({
      booking: bookings,
      projectName: projects.name,
      projectCity: projects.city,
      projectLocality: projects.locality,
      reraStatus: projects.reraStatus,
      reraNumber: projects.reraNumber,
      plotNumber: plots.plotNumber,
      plotAreaSqft: plots.areaSqft,
      plotFacing: plots.facing,
      plotRatePerSqft: plots.pricePerSqft,
      parcelCode: parcels.parcelCode,
      parcelAreaSqft: parcels.areaSqft,
      parcelRatePerSqft: parcels.pricePerSqft,
      leadName: leads.fullName,
      leadOwnerId: leads.ownerId,
      contactPhone: contacts.primaryPhoneE164,
      contactEmail: contacts.email,
      ownerName: users.name,
    })
    .from(bookings)
    .innerJoin(projects, eq(bookings.projectId, projects.id))
    .innerJoin(leads, eq(bookings.leadId, leads.id))
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .leftJoin(plots, eq(bookings.plotId, plots.id))
    .leftJoin(parcels, eq(bookings.parcelId, parcels.id))
    .leftJoin(users, eq(leads.ownerId, users.id));

  const rows = await (filters.bookingId
    ? baseQuery.where(
        sql`${bookings.orgId} = ${orgId} AND ${bookings.id} = ${filters.bookingId}`,
      )
    : filters.ownerOnlyUserId
      ? baseQuery
          .where(
            sql`${bookings.orgId} = ${orgId} AND ${leads.ownerId} = ${filters.ownerOnlyUserId}`,
          )
          .orderBy(desc(bookings.bookedAt), desc(bookings.createdAt))
      : baseQuery
          .where(eq(bookings.orgId, orgId))
          .orderBy(desc(bookings.bookedAt), desc(bookings.createdAt)));

  if (rows.length === 0) {
    return {
      rows: [],
      installmentsByBooking: new Map<
        string,
        (typeof bookingInstallments.$inferSelect)[]
      >(),
      paymentsByBooking: new Map<
        string,
        {
          payment: typeof payments.$inferSelect;
          recordedByName: string | null;
        }[]
      >(),
      docsByBooking: new Map<
        string,
        {
          doc: typeof documents.$inferSelect;
          generatedByName: string | null;
        }[]
      >(),
      userNamesById: new Map<string, string>(),
    };
  }

  const bookingIds = rows.map((r) => r.booking.id);
  const extraUserIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.booking.bookedById, r.booking.cancelledById])
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const [instRows, payRows, docRows, extraUsers] = await Promise.all([
    db
      .select()
      .from(bookingInstallments)
      .where(inArray(bookingInstallments.bookingId, bookingIds))
      .orderBy(
        asc(bookingInstallments.dueDate),
        asc(bookingInstallments.sortOrder),
      ),
    db
      .select({
        payment: payments,
        recordedByName: users.name,
      })
      .from(payments)
      .leftJoin(users, eq(payments.recordedById, users.id))
      .where(inArray(payments.bookingId, bookingIds))
      .orderBy(asc(payments.paidAt), asc(payments.createdAt)),
    db
      .select({
        doc: documents,
        generatedByName: users.name,
      })
      .from(documents)
      .leftJoin(users, eq(documents.generatedById, users.id))
      .where(inArray(documents.bookingId, bookingIds))
      .orderBy(desc(documents.generatedAt)),
    extraUserIds.length > 0
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, extraUserIds))
      : Promise.resolve([]),
  ]);

  const installmentsByBooking = new Map<
    string,
    (typeof bookingInstallments.$inferSelect)[]
  >();
  for (const inst of instRows) {
    const arr = installmentsByBooking.get(inst.bookingId) ?? [];
    arr.push(inst);
    installmentsByBooking.set(inst.bookingId, arr);
  }

  const paymentsByBooking = new Map<
    string,
    { payment: typeof payments.$inferSelect; recordedByName: string | null }[]
  >();
  for (const p of payRows) {
    const arr = paymentsByBooking.get(p.payment.bookingId) ?? [];
    arr.push(p);
    paymentsByBooking.set(p.payment.bookingId, arr);
  }

  const docsByBooking = new Map<
    string,
    { doc: typeof documents.$inferSelect; generatedByName: string | null }[]
  >();
  for (const d of docRows) {
    if (!d.doc.bookingId) continue;
    const arr = docsByBooking.get(d.doc.bookingId) ?? [];
    arr.push(d);
    docsByBooking.set(d.doc.bookingId, arr);
  }

  const userNamesById = new Map<string, string>();
  for (const u of extraUsers) {
    userNamesById.set(u.id, u.name);
  }

  return {
    rows,
    installmentsByBooking,
    paymentsByBooking,
    docsByBooking,
    userNamesById,
  };
}
