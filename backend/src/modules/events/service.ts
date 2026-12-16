import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import {
  bookings,
  campaigns,
  contactIdentities,
  eventRegistrations,
  events,
  landingPages,
  leadEvents,
  leads,
  projects,
  siteVisits,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import { maskPhone } from "../leads/masking.js";
import { normalizePhoneE164 } from "../leads/phone.js";
import { buildEventLandingContent, buildEventSlugBase } from "./landing-template.js";
import { computeEventRoi } from "./roi.js";
import type {
  createEventBodySchema,
  registerAttendeeBodySchema,
  staffCheckInBodySchema,
} from "./schemas.js";

function assertEventsAccess(user: AuthUserContext): {
  orgId: string;
  maskContacts: boolean;
} {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  if (user.role === "agent") {
    throw new AuthorizationError(
      "Agents cannot access Events & Exhibitions management",
      403,
    );
  }
  return {
    orgId: user.orgId,
    maskContacts: user.role === "marketing",
  };
}

function createQrToken(): string {
  return `RIR-EVT-${randomBytes(4).toString("hex").toUpperCase()}`;
}

async function computeAttributionCounts(
  orgId: string,
  eventIds: string[],
  landingPageIdsByEvent: Map<string, string | null>,
  regsByEvent: Map<string, Array<{ leadId: string | null; checkedInAt: Date | null }>>,
) {
  const leadIdsSet = new Set<string>();
  const lpIds = new Set<string>();
  for (const eventId of eventIds) {
    for (const reg of regsByEvent.get(eventId) ?? []) {
      if (reg.leadId) leadIdsSet.add(reg.leadId);
    }
    const lpId = landingPageIdsByEvent.get(eventId);
    if (lpId) lpIds.add(lpId);
  }

  const leadsFromLps =
    lpIds.size > 0
      ? await getDb()
          .select({ id: leads.id, landingPageId: leads.landingPageId })
          .from(leads)
          .where(and(eq(leads.orgId, orgId), inArray(leads.landingPageId, Array.from(lpIds))))
      : [];

  const leadsByLp = new Map<string, string[]>();
  for (const l of leadsFromLps) {
    leadIdsSet.add(l.id);
    if (l.landingPageId) {
      const list = leadsByLp.get(l.landingPageId) ?? [];
      list.push(l.id);
      leadsByLp.set(l.landingPageId, list);
    }
  }

  const allLeadIds = Array.from(leadIdsSet);
  const [visitRows, bookingRows] =
    allLeadIds.length > 0
      ? await Promise.all([
          getDb()
            .select({ id: siteVisits.id, leadId: siteVisits.leadId })
            .from(siteVisits)
            .where(
              and(
                eq(siteVisits.orgId, orgId),
                inArray(siteVisits.leadId, allLeadIds),
                ne(siteVisits.outcome, "cancelled"),
              ),
            ),
          getDb()
            .select({ id: bookings.id, leadId: bookings.leadId })
            .from(bookings)
            .where(
              and(
                eq(bookings.orgId, orgId),
                inArray(bookings.leadId, allLeadIds),
                ne(bookings.status, "cancelled"),
              ),
            ),
        ])
      : [[], []];

  const visitsByLead = new Map<string, number>();
  for (const v of visitRows) {
    visitsByLead.set(v.leadId, (visitsByLead.get(v.leadId) ?? 0) + 1);
  }
  const bookingsByLead = new Map<string, number>();
  for (const b of bookingRows) {
    bookingsByLead.set(b.leadId, (bookingsByLead.get(b.leadId) ?? 0) + 1);
  }

  return { leadsByLp, visitsByLead, bookingsByLead };
}

function serializeRegistration(
  reg: typeof eventRegistrations.$inferSelect,
  maskContacts: boolean,
) {
  return {
    id: reg.id,
    eventId: reg.eventId,
    leadId: maskContacts ? null : reg.leadId,
    attendeeName: reg.attendeeName,
    phoneDisplay: maskContacts ? maskPhone(reg.phoneE164) : reg.phoneE164,
    phoneMasked: maskContacts,
    qrToken: reg.qrToken,
    checkedInAt: reg.checkedInAt?.toISOString() ?? null,
    createdAt: reg.createdAt.toISOString(),
  };
}

export async function listEventsService(user: AuthUserContext) {
  const { orgId } = assertEventsAccess(user);
  const db = getDb();

  const rows = await db
    .select({
      event: events,
      projectName: projects.name,
      campaignName: campaigns.name,
      lpSlug: landingPages.slug,
      lpPublished: landingPages.isPublished,
    })
    .from(events)
    .leftJoin(projects, eq(events.projectId, projects.id))
    .leftJoin(campaigns, eq(events.campaignId, campaigns.id))
    .leftJoin(landingPages, eq(events.landingPageId, landingPages.id))
    .where(eq(events.orgId, orgId))
    .orderBy(desc(events.startsAt));

  if (rows.length === 0) {
    return { items: [], total: 0 };
  }

  const eventIds = rows.map((r) => r.event.id);
  const regs = await db
    .select({
      eventId: eventRegistrations.eventId,
      leadId: eventRegistrations.leadId,
      checkedInAt: eventRegistrations.checkedInAt,
    })
    .from(eventRegistrations)
    .where(inArray(eventRegistrations.eventId, eventIds));

  const regsByEvent = new Map<string, Array<{ leadId: string | null; checkedInAt: Date | null }>>();
  const lpByEvent = new Map<string, string | null>();
  for (const r of rows) {
    lpByEvent.set(r.event.id, r.event.landingPageId);
  }
  for (const reg of regs) {
    const arr = regsByEvent.get(reg.eventId) ?? [];
    arr.push({ leadId: reg.leadId, checkedInAt: reg.checkedInAt });
    regsByEvent.set(reg.eventId, arr);
  }

  const { leadsByLp, visitsByLead, bookingsByLead } = await computeAttributionCounts(
    orgId,
    eventIds,
    lpByEvent,
    regsByEvent,
  );

  const items = rows.map((r) => {
    const eventRegs = regsByEvent.get(r.event.id) ?? [];
    const distinctLeadIds = new Set<string>();
    let checkedInCount = 0;
    for (const reg of eventRegs) {
      if (reg.checkedInAt) checkedInCount += 1;
      if (reg.leadId) distinctLeadIds.add(reg.leadId);
    }
    if (r.event.landingPageId) {
      for (const lid of leadsByLp.get(r.event.landingPageId) ?? []) {
        distinctLeadIds.add(lid);
      }
    }
    let attributedVisitsCount = 0;
    let attributedBookingsCount = 0;
    for (const lid of distinctLeadIds) {
      attributedVisitsCount += visitsByLead.get(lid) ?? 0;
      attributedBookingsCount += bookingsByLead.get(lid) ?? 0;
    }

    return {
      id: r.event.id,
      title: r.event.title,
      venue: r.event.venue,
      city: r.event.city,
      startsAt: r.event.startsAt.toISOString(),
      endsAt: r.event.endsAt?.toISOString() ?? null,
      capacity: r.event.capacity,
      projectId: r.event.projectId,
      projectName: r.projectName ?? null,
      campaignId: r.event.campaignId,
      campaignName: r.campaignName ?? null,
      landingPageId: r.event.landingPageId,
      landingPageSlug: r.lpSlug ?? null,
      landingPagePublished: Boolean(r.lpPublished),
      roi: computeEventRoi({
        budgetInr: Number(r.event.budgetInr ?? 0),
        registrationsCount: eventRegs.length,
        checkedInCount,
        attributedVisitsCount,
        attributedBookingsCount,
      }),
      createdAt: r.event.createdAt.toISOString(),
    };
  });

  return { items, total: items.length };
}

export async function createEventService(
  user: AuthUserContext,
  body: z.infer<typeof createEventBodySchema>,
  ipAddress: string | null,
) {
  const { orgId } = assertEventsAccess(user);
  const db = getDb();

  let projectRow: typeof projects.$inferSelect | null = null;
  if (body.projectId) {
    const [p] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, body.projectId), eq(projects.orgId, orgId)))
      .limit(1);
    if (!p) throw new AuthorizationError("Project not found", 404);
    projectRow = p;
  }

  let campaignName: string | null = null;
  if (body.campaignId) {
    const [c] = await db
      .select({ id: campaigns.id, name: campaigns.name })
      .from(campaigns)
      .where(and(eq(campaigns.id, body.campaignId), eq(campaigns.orgId, orgId)))
      .limit(1);
    if (!c) throw new AuthorizationError("Campaign not found", 404);
    campaignName = c.name;
  }

  const startsAt = new Date(body.startsAt);
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;
  if (endsAt && endsAt.getTime() < startsAt.getTime()) {
    throw new AuthorizationError("End time must be after start time", 400);
  }

  const reraBlocked = Boolean(
    projectRow && projectRow.reraStatus === "registered" && !projectRow.reraNumber,
  );

  const created = await db.transaction(async (tx) => {
    let landingPageId: string | null = null;
    let landingPageSlug: string | null = null;
    let landingPagePublished = false;
    let landingPageAutoCreated = false;
    let landingPageNote: string | null = null;

    if (body.createLandingPage) {
      const baseSlug = buildEventSlugBase(body.title);
      const suffix = randomBytes(2).toString("hex");
      const [existingSlug] = await tx
        .select({ id: landingPages.id })
        .from(landingPages)
        .where(and(eq(landingPages.orgId, orgId), eq(landingPages.slug, baseSlug)))
        .limit(1);
      const finalSlug = existingSlug ? `${baseSlug.slice(0, 50)}-${suffix}` : baseSlug;

      const content = buildEventLandingContent({
        title: body.title,
        venue: body.venue,
        city: body.city,
        startsAt,
        projectName: projectRow?.name ?? null,
      });

      const shouldPublish = !reraBlocked;
      const now = new Date();
      const [lp] = await tx
        .insert(landingPages)
        .values({
          orgId,
          projectId: body.projectId ?? null,
          campaignId: body.campaignId ?? null,
          slug: finalSlug,
          title: `${body.title} · RSVP`,
          publishedTitle: shouldPublish ? `${body.title} · RSVP` : null,
          template: "plotted_layout",
          language: "en",
          contentJson: content,
          publishedContentJson: shouldPublish ? content : null,
          isPublished: shouldPublish,
          publishedAt: shouldPublish ? now : null,
        })
        .returning();

      if (!lp) {
        throw new Error("Failed to insert auto-created event landing page");
      }

      landingPageId = lp.id;
      landingPageSlug = lp.slug;
      landingPagePublished = lp.isPublished;
      landingPageAutoCreated = true;
      if (reraBlocked) {
        landingPageNote =
          "Linked project is RERA-registered without a RERA number; landing page saved as Draft until RERA number is added.";
      }
    }

    const [ev] = await tx
      .insert(events)
      .values({
        orgId,
        projectId: body.projectId ?? null,
        campaignId: body.campaignId ?? null,
        landingPageId,
        title: body.title,
        venue: body.venue,
        city: body.city,
        startsAt,
        endsAt,
        capacity: body.capacity,
        budgetInr: String(Math.round(body.budgetInr)),
      })
      .returning();

    if (!ev) {
      throw new Error("Failed to insert event");
    }

    return {
      ev,
      landingPageSlug,
      landingPagePublished,
      landingPageAutoCreated,
      landingPageNote,
    };
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "event_created",
    targetType: "event",
    targetId: created.ev.id,
    ipAddress,
    metadata: {
      title: created.ev.title,
      landingPageId: created.ev.landingPageId,
      landingPagePublished: created.landingPagePublished,
    },
  });

  return {
    event: {
      id: created.ev.id,
      title: created.ev.title,
      venue: created.ev.venue,
      city: created.ev.city,
      startsAt: created.ev.startsAt.toISOString(),
      endsAt: created.ev.endsAt?.toISOString() ?? null,
      capacity: created.ev.capacity,
      projectId: created.ev.projectId,
      projectName: projectRow?.name ?? null,
      campaignId: created.ev.campaignId,
      campaignName,
      landingPageId: created.ev.landingPageId,
      landingPageSlug: created.landingPageSlug,
      landingPagePublished: created.landingPagePublished,
      roi: computeEventRoi({
        budgetInr: Number(created.ev.budgetInr ?? 0),
        registrationsCount: 0,
        checkedInCount: 0,
        attributedVisitsCount: 0,
        attributedBookingsCount: 0,
      }),
      createdAt: created.ev.createdAt.toISOString(),
    },
    landingPageAutoCreated: created.landingPageAutoCreated,
    landingPagePublished: created.landingPagePublished,
    landingPageNote: created.landingPageNote,
  };
}

export async function getEventDetailService(user: AuthUserContext, eventId: string) {
  const { orgId, maskContacts } = assertEventsAccess(user);
  const db = getDb();

  const [row] = await db
    .select({
      event: events,
      projectName: projects.name,
      campaignName: campaigns.name,
      lpSlug: landingPages.slug,
      lpPublished: landingPages.isPublished,
    })
    .from(events)
    .leftJoin(projects, eq(events.projectId, projects.id))
    .leftJoin(campaigns, eq(events.campaignId, campaigns.id))
    .leftJoin(landingPages, eq(events.landingPageId, landingPages.id))
    .where(and(eq(events.id, eventId), eq(events.orgId, orgId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Event not found", 404);
  }

  const allRegs = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.orgId, orgId),
        eq(eventRegistrations.eventId, eventId),
      ),
    )
    .orderBy(desc(eventRegistrations.createdAt));

  const regsByEvent = new Map([[eventId, allRegs]]);
  const lpByEvent = new Map([[eventId, row.event.landingPageId]]);
  const { leadsByLp, visitsByLead, bookingsByLead } = await computeAttributionCounts(
    orgId,
    [eventId],
    lpByEvent,
    regsByEvent,
  );

  const distinctLeadIds = new Set<string>();
  let checkedInCount = 0;
  for (const reg of allRegs) {
    if (reg.checkedInAt) checkedInCount += 1;
    if (reg.leadId) distinctLeadIds.add(reg.leadId);
  }
  if (row.event.landingPageId) {
    for (const lid of leadsByLp.get(row.event.landingPageId) ?? []) {
      distinctLeadIds.add(lid);
    }
  }
  let attributedVisitsCount = 0;
  let attributedBookingsCount = 0;
  for (const lid of distinctLeadIds) {
    attributedVisitsCount += visitsByLead.get(lid) ?? 0;
    attributedBookingsCount += bookingsByLead.get(lid) ?? 0;
  }

  const MAX_RETURNED_REGS = 200;
  const visibleRegs = allRegs.slice(0, MAX_RETURNED_REGS);

  return {
    event: {
      id: row.event.id,
      title: row.event.title,
      venue: row.event.venue,
      city: row.event.city,
      startsAt: row.event.startsAt.toISOString(),
      endsAt: row.event.endsAt?.toISOString() ?? null,
      capacity: row.event.capacity,
      projectId: row.event.projectId,
      projectName: row.projectName ?? null,
      campaignId: row.event.campaignId,
      campaignName: row.campaignName ?? null,
      landingPageId: row.event.landingPageId,
      landingPageSlug: row.lpSlug ?? null,
      landingPagePublished: Boolean(row.lpPublished),
      roi: computeEventRoi({
        budgetInr: Number(row.event.budgetInr ?? 0),
        registrationsCount: allRegs.length,
        checkedInCount,
        attributedVisitsCount,
        attributedBookingsCount,
      }),
      createdAt: row.event.createdAt.toISOString(),
    },
    registrations: visibleRegs.map((r) => serializeRegistration(r, maskContacts)),
    registrationsTruncated: allRegs.length > MAX_RETURNED_REGS,
    checkinPath: `/checkin/${row.event.id}`,
  };
}

export async function registerEventAttendeeService(
  user: AuthUserContext,
  eventId: string,
  body: z.infer<typeof registerAttendeeBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, maskContacts } = assertEventsAccess(user);
  const db = getDb();

  const [ev] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.orgId, orgId)))
    .limit(1);
  if (!ev) throw new AuthorizationError("Event not found", 404);

  const phoneE164 = normalizePhoneE164(body.phone);
  if (!phoneE164) {
    throw new AuthorizationError("Valid Indian or E.164 phone number is required", 400);
  }

  let matchedLeadId: string | null = body.leadId ?? null;
  if (matchedLeadId) {
    const [leadRow] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.id, matchedLeadId), eq(leads.orgId, orgId)))
      .limit(1);
    if (!leadRow) throw new AuthorizationError("Lead not found", 404);
  } else {
    const [ident] = await db
      .select({ contactId: contactIdentities.contactId })
      .from(contactIdentities)
      .where(
        and(
          eq(contactIdentities.orgId, orgId),
          eq(contactIdentities.phoneE164, phoneE164),
        ),
      )
      .limit(1);
    if (ident) {
      const [leadByContact] = await db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.orgId, orgId), eq(leads.contactId, ident.contactId)))
        .limit(1);
      matchedLeadId = leadByContact?.id ?? null;
    }
  }

  const [existing] = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.orgId, orgId),
        eq(eventRegistrations.eventId, eventId),
        eq(eventRegistrations.phoneE164, phoneE164),
      ),
    )
    .limit(1);
  if (existing) {
    return { registration: serializeRegistration(existing, maskContacts) };
  }

  const [reg] = await db
    .insert(eventRegistrations)
    .values({
      orgId,
      eventId,
      leadId: matchedLeadId,
      attendeeName: body.attendeeName.trim(),
      phoneE164,
      qrToken: createQrToken(),
    })
    .returning();

  if (!reg) {
    throw new Error("Failed to create event registration");
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "event_registration_created",
    targetType: "event_registration",
    targetId: reg.id,
    ipAddress,
    metadata: { eventId, leadId: matchedLeadId },
  });

  return { registration: serializeRegistration(reg, maskContacts) };
}

export async function staffCheckInService(
  user: AuthUserContext,
  eventId: string,
  body: z.infer<typeof staffCheckInBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, maskContacts } = assertEventsAccess(user);
  const db = getDb();

  const matchCond = body.registrationId
    ? eq(eventRegistrations.id, body.registrationId)
    : eq(eventRegistrations.qrToken, (body.qrToken ?? "").trim().toUpperCase());

  const [reg] = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.orgId, orgId),
        eq(eventRegistrations.eventId, eventId),
        matchCond,
      ),
    )
    .limit(1);

  if (!reg) {
    throw new AuthorizationError("Attendee registration not found", 404);
  }

  if (reg.checkedInAt) {
    return {
      ok: true,
      alreadyCheckedIn: true,
      registration: serializeRegistration(reg, maskContacts),
    };
  }

  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventRegistrations)
      .set({ checkedInAt: now })
      .where(
        and(
          eq(eventRegistrations.id, reg.id),
          isNull(eventRegistrations.checkedInAt),
        ),
      )
      .returning();

    const row = rows[0];
    if (!row) {
      return reg;
    }

    if (reg.leadId) {
      await tx.insert(leadEvents).values({
        orgId,
        leadId: reg.leadId,
        actorId: user.id,
        eventType: "event_checkin",
        summary: "Attendee checked in at event by CRM staff",
        metadata: { eventId, registrationId: reg.id, mode: "staff" },
      });
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(and(eq(leads.id, reg.leadId), eq(leads.orgId, orgId)));
    }
    return row;
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "event_checked_in",
    targetType: "event_registration",
    targetId: updated.id,
    ipAddress,
    metadata: { eventId, mode: "staff" },
  });

  return {
    ok: true,
    alreadyCheckedIn: false,
    registration: serializeRegistration(updated, maskContacts),
  };
}
