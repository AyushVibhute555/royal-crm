import { and, count, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import {
  contacts,
  leadEvents,
  leads,
  projects,
  siteVisits,
  tasks,
  users,
  visitFeedback,
} from "../../db/schema/index.js";
import { safeTriggerAutomations } from "../../automation/index.js";
import { maybeRecordSimulatedCapiEventTx } from "../../integrations/capi/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import type {
  createVisitBodySchema,
  createVisitFeedbackBodySchema,
  listVisitsQuerySchema,
  updateVisitOutcomeBodySchema,
} from "./schemas.js";
import {
  getIstDateString,
  hasRemainingSlotCapacity,
  serializeVisitPhone,
} from "./visits.helpers.js";

function assertVisitsAccess(user: AuthUserContext): {
  orgId: string;
  agentIdOnly: string | null;
} {
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  if (user.role === "marketing") {
    throw new AuthorizationError(
      "Marketing role does not have access to individual site visits",
      403,
    );
  }
  return {
    orgId: user.orgId,
    agentIdOnly: user.role === "agent" ? user.id : null,
  };
}

async function hydrateVisits(
  rows: Array<{
    visit: typeof siteVisits.$inferSelect;
    leadName: string;
    leadStage: string;
    leadPhone: string | null;
    projectName: string;
    assigneeName: string | null;
  }>,
  orgId: string,
  userRole: AuthUserContext["role"],
) {
  if (rows.length === 0) return [];
  const db = getDb();
  const visitIds = rows.map((r) => r.visit.id);

  const [fbRows, slotCountRows] = await Promise.all([
    db
      .select({
        fb: visitFeedback,
        submittedByName: users.name,
      })
      .from(visitFeedback)
      .leftJoin(users, eq(visitFeedback.submittedById, users.id))
      .where(
        and(
          eq(visitFeedback.orgId, orgId),
          inArray(visitFeedback.siteVisitId, visitIds),
        ),
      )
      .orderBy(desc(visitFeedback.createdAt)),
    db
      .select({
        projectId: siteVisits.projectId,
        slotLabel: siteVisits.slotLabel,
        istDate: sql<string>`to_char(${siteVisits.scheduledAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`,
        cnt: count(),
      })
      .from(siteVisits)
      .where(
        and(
          eq(siteVisits.orgId, orgId),
          inArray(siteVisits.outcome, ["scheduled", "rescheduled"]),
        ),
      )
      .groupBy(
        siteVisits.projectId,
        siteVisits.slotLabel,
        sql`to_char(${siteVisits.scheduledAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`,
      ),
  ]);

  const fbByVisit = new Map<string, Array<{
    id: string;
    rating: number;
    interestLevel: string;
    notes: string | null;
    submittedByName: string | null;
    createdAt: string;
  }>>();
  for (const r of fbRows) {
    const arr = fbByVisit.get(r.fb.siteVisitId) ?? [];
    arr.push({
      id: r.fb.id,
      rating: r.fb.rating,
      interestLevel: r.fb.interestLevel,
      notes: r.fb.notes,
      submittedByName: r.submittedByName,
      createdAt: r.fb.createdAt.toISOString(),
    });
    fbByVisit.set(r.fb.siteVisitId, arr);
  }

  const slotMap = new Map<string, number>();
  for (const s of slotCountRows) {
    slotMap.set(`${s.projectId}|${s.istDate}|${s.slotLabel}`, Number(s.cnt));
  }

  return rows.map((r) => {
    const istDate = getIstDateString(r.visit.scheduledAt);
    const masked = serializeVisitPhone(r.leadPhone, userRole);
    const slotKey = `${r.visit.projectId}|${istDate}|${r.visit.slotLabel}`;
    return {
      id: r.visit.id,
      leadId: r.visit.leadId,
      leadName: r.leadName,
      leadStage: r.leadStage,
      leadPhone: masked.phone,
      isContactMasked: masked.isMasked,
      projectId: r.visit.projectId,
      projectName: r.projectName,
      assignedToId: r.visit.assignedToId,
      assignedToName: r.assigneeName,
      scheduledAt: r.visit.scheduledAt.toISOString(),
      istDate,
      slotLabel: r.visit.slotLabel,
      capacity: r.visit.capacity,
      slotBookedCount: slotMap.get(slotKey) ?? 0,
      pickupPoint: r.visit.pickupPoint,
      groupTripId: r.visit.groupTripId,
      vehicleNotes: r.visit.vehicleNotes,
      outcome: r.visit.outcome,
      reminder24hSent: r.visit.reminder24hSent,
      reminder2hSent: r.visit.reminder2hSent,
      feedback: fbByVisit.get(r.visit.id) ?? [],
      createdAt: r.visit.createdAt.toISOString(),
    };
  });
}

export async function listVisitsService(
  user: AuthUserContext,
  query: z.infer<typeof listVisitsQuerySchema>,
) {
  const { orgId, agentIdOnly } = assertVisitsAccess(user);
  const db = getDb();

  const conditions: SQL[] = [eq(siteVisits.orgId, orgId)];
  if (agentIdOnly) {
    conditions.push(eq(leads.ownerId, agentIdOnly));
  }
  if (query.projectId) {
    conditions.push(eq(siteVisits.projectId, query.projectId));
  }
  if (query.outcome) {
    conditions.push(eq(siteVisits.outcome, query.outcome));
  }
  if (query.assignedToId) {
    conditions.push(eq(siteVisits.assignedToId, query.assignedToId));
  }
  if (query.groupTripId) {
    conditions.push(eq(siteVisits.groupTripId, query.groupTripId));
  }
  if (query.dateFrom) {
    const d = new Date(query.dateFrom);
    if (!Number.isNaN(d.getTime())) conditions.push(gte(siteVisits.scheduledAt, d));
  }
  if (query.dateTo) {
    const d = new Date(query.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      conditions.push(lte(siteVisits.scheduledAt, d));
    }
  }
  if (query.q && query.q.trim()) {
    const pat = `%${query.q.trim()}%`;
    conditions.push(
      or(
        sql`${leads.fullName} ILIKE ${pat}`,
        sql`${projects.name} ILIKE ${pat}`,
        sql`${siteVisits.pickupPoint} ILIKE ${pat}`,
        sql`${siteVisits.groupTripId} ILIKE ${pat}`,
      )!,
    );
  }

  const countConditions: SQL[] = [eq(siteVisits.orgId, orgId)];
  if (agentIdOnly) countConditions.push(eq(leads.ownerId, agentIdOnly));

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.pageSize;

  const [countRows, [totalRow], visitRows] = await Promise.all([
    db
      .select({ outcome: siteVisits.outcome, cnt: count() })
      .from(siteVisits)
      .innerJoin(leads, eq(siteVisits.leadId, leads.id))
      .where(and(...countConditions))
      .groupBy(siteVisits.outcome),
    db
      .select({ value: count() })
      .from(siteVisits)
      .innerJoin(leads, eq(siteVisits.leadId, leads.id))
      .innerJoin(projects, eq(siteVisits.projectId, projects.id))
      .where(whereClause),
    db
      .select({
        visit: siteVisits,
        leadName: leads.fullName,
        leadStage: leads.stage,
        leadPhone: contacts.primaryPhoneE164,
        projectName: projects.name,
        assigneeName: users.name,
      })
      .from(siteVisits)
      .innerJoin(leads, eq(siteVisits.leadId, leads.id))
      .innerJoin(contacts, eq(leads.contactId, contacts.id))
      .innerJoin(projects, eq(siteVisits.projectId, projects.id))
      .leftJoin(users, eq(siteVisits.assignedToId, users.id))
      .where(whereClause)
      .orderBy(desc(siteVisits.scheduledAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  const countsByOutcome = {
    scheduled: 0,
    attended: 0,
    no_show: 0,
    rescheduled: 0,
    cancelled: 0,
  };
  for (const r of countRows) {
    countsByOutcome[r.outcome] = Number(r.cnt);
  }

  const items = await hydrateVisits(visitRows, orgId, user.role);
  return {
    role: user.role,
    page: query.page,
    pageSize: query.pageSize,
    total: Number(totalRow?.value ?? 0),
    countsByOutcome,
    items,
  };
}

export async function listLeadVisitsService(
  user: AuthUserContext,
  leadId: string,
) {
  const { orgId, agentIdOnly } = assertVisitsAccess(user);
  const db = getDb();

  const [leadRow] = await db
    .select({ id: leads.id, ownerId: leads.ownerId })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)))
    .limit(1);

  if (!leadRow || (agentIdOnly && leadRow.ownerId !== agentIdOnly)) {
    throw new AuthorizationError("Lead not found", 404);
  }

  const rows = await db
    .select({
      visit: siteVisits,
      leadName: leads.fullName,
      leadStage: leads.stage,
      leadPhone: contacts.primaryPhoneE164,
      projectName: projects.name,
      assigneeName: users.name,
    })
    .from(siteVisits)
    .innerJoin(leads, eq(siteVisits.leadId, leads.id))
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .innerJoin(projects, eq(siteVisits.projectId, projects.id))
    .leftJoin(users, eq(siteVisits.assignedToId, users.id))
    .where(and(eq(siteVisits.orgId, orgId), eq(siteVisits.leadId, leadId)))
    .orderBy(desc(siteVisits.scheduledAt));

  return { items: await hydrateVisits(rows, orgId, user.role) };
}

export async function createVisitService(
  user: AuthUserContext,
  body: z.infer<typeof createVisitBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, agentIdOnly } = assertVisitsAccess(user);
  const db = getDb();
  const scheduledAt = new Date(body.scheduledAt);
  const now = new Date();
  const istDate = getIstDateString(scheduledAt);

  const txRes = await db.transaction(async (tx) => {
    const [leadRow] = await tx
      .select()
      .from(leads)
      .where(and(eq(leads.id, body.leadId), eq(leads.orgId, orgId)))
      .limit(1);

    if (!leadRow || (agentIdOnly && leadRow.ownerId !== agentIdOnly)) {
      throw new AuthorizationError("Lead not found", 404);
    }

    const [projRow] = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.id, body.projectId), eq(projects.orgId, orgId)))
      .limit(1);

    if (!projRow) {
      throw new AuthorizationError("Project not found", 404);
    }

    // Lock per project+slot+IST-date to guarantee race-safe capacity checks
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`visit-slot:${orgId}:${body.projectId}:${istDate}:${body.slotLabel}`}))`,
    );

    const [slotRow] = await tx
      .select({ cnt: count() })
      .from(siteVisits)
      .where(
        and(
          eq(siteVisits.orgId, orgId),
          eq(siteVisits.projectId, body.projectId),
          eq(siteVisits.slotLabel, body.slotLabel),
          inArray(siteVisits.outcome, ["scheduled", "rescheduled"]),
          sql`to_char(${siteVisits.scheduledAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') = ${istDate}`,
        ),
      );

    if (
      !hasRemainingSlotCapacity({
        activeBookingsCount: Number(slotRow?.cnt ?? 0),
        slotCapacity: body.capacity,
      })
    ) {
      throw new AuthorizationError(
        `Visit slot "${body.slotLabel}" on ${istDate} is full (${body.capacity}/${body.capacity}). Choose another slot or increase capacity.`,
        409,
      );
    }

    const assignedToId = agentIdOnly
      ? user.id
      : (body.assignedToId ?? leadRow.ownerId ?? user.id);

    const [inserted] = await tx
      .insert(siteVisits)
      .values({
        orgId,
        leadId: leadRow.id,
        projectId: body.projectId,
        assignedToId,
        scheduledAt,
        slotLabel: body.slotLabel,
        capacity: body.capacity,
        pickupPoint: body.pickupPoint ?? null,
        groupTripId: body.groupTripId ?? null,
        vehicleNotes: body.vehicleNotes ?? null,
        outcome: "scheduled",
      })
      .returning();

    const advanceableStages = ["new", "contacted", "qualified"];
    const stageChanged = advanceableStages.includes(leadRow.stage);

    await tx
      .update(leads)
      .set({
        ...(stageChanged ? { stage: "visit_scheduled" } : {}),
        firstResponseAt: leadRow.firstResponseAt ?? now,
        lastActivityAt: now,
        updatedAt: now,
      })
      .where(eq(leads.id, leadRow.id));

    await tx.insert(leadEvents).values({
      orgId,
      leadId: leadRow.id,
      actorId: user.id,
      eventType: "visit_scheduled",
      summary: `Site visit scheduled for ${projRow.name} (${body.slotLabel} on ${istDate})`,
      metadata: {
        siteVisitId: inserted!.id,
        projectId: body.projectId,
        slotLabel: body.slotLabel,
        pickupPoint: body.pickupPoint ?? null,
        groupTripId: body.groupTripId ?? null,
      },
    });

    return {
      visitId: inserted!.id,
      stageChanged,
      previousStage: leadRow.stage,
    };
  });

  if (txRes.stageChanged) {
    await safeTriggerAutomations({
      orgId,
      trigger: "stage_changed",
      leadId: body.leadId,
      stageFrom: txRes.previousStage,
      stageTo: "visit_scheduled",
    });
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "site_visit_scheduled",
    targetType: "site_visit",
    targetId: txRes.visitId,
    ipAddress,
    metadata: { leadId: body.leadId, projectId: body.projectId, slotLabel: body.slotLabel },
  });

  const rows = await db
    .select({
      visit: siteVisits,
      leadName: leads.fullName,
      leadStage: leads.stage,
      leadPhone: contacts.primaryPhoneE164,
      projectName: projects.name,
      assigneeName: users.name,
    })
    .from(siteVisits)
    .innerJoin(leads, eq(siteVisits.leadId, leads.id))
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .innerJoin(projects, eq(siteVisits.projectId, projects.id))
    .leftJoin(users, eq(siteVisits.assignedToId, users.id))
    .where(eq(siteVisits.id, txRes.visitId))
    .limit(1);

  const hydrated = await hydrateVisits(rows, orgId, user.role);
  return hydrated[0]!;
}

export async function updateVisitOutcomeService(
  user: AuthUserContext,
  visitId: string,
  body: z.infer<typeof updateVisitOutcomeBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, agentIdOnly } = assertVisitsAccess(user);
  const db = getDb();
  const now = new Date();

  const txRes = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        visit: siteVisits,
        lead: leads,
      })
      .from(siteVisits)
      .innerJoin(leads, eq(siteVisits.leadId, leads.id))
      .where(and(eq(siteVisits.id, visitId), eq(siteVisits.orgId, orgId)))
      .for("update")
      .limit(1);

    if (!existing || (agentIdOnly && existing.lead.ownerId !== agentIdOnly)) {
      throw new AuthorizationError("Site visit not found", 404);
    }

    const nextScheduledAt = body.scheduledAt
      ? new Date(body.scheduledAt)
      : existing.visit.scheduledAt;
    const nextSlotLabel = body.slotLabel ?? existing.visit.slotLabel;

    await tx
      .update(siteVisits)
      .set({
        outcome: body.outcome,
        scheduledAt: nextScheduledAt,
        slotLabel: nextSlotLabel,
        ...(body.outcome === "rescheduled"
          ? { reminder24hSent: false, reminder2hSent: false }
          : {}),
        updatedAt: now,
      })
      .where(eq(siteVisits.id, visitId));

    let stageChanged = false;
    const preVisitedStages = ["new", "contacted", "qualified", "visit_scheduled"];
    if (body.outcome === "attended" && preVisitedStages.includes(existing.lead.stage)) {
      await tx
        .update(leads)
        .set({ stage: "visited", lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, existing.lead.id));
      stageChanged = true;

      await maybeRecordSimulatedCapiEventTx(tx, {
        orgId,
        leadId: existing.lead.id,
        stage: "visited",
      });
    } else if (body.outcome === "no_show") {
      await tx.insert(tasks).values({
        orgId,
        leadId: existing.lead.id,
        assignedToId: existing.visit.assignedToId ?? existing.lead.ownerId,
        createdById: user.id,
        title: "No-show recovery: call prospect & reschedule cab visit",
        taskType: "call",
        dueAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
        status: "open",
      });
    }

    await tx.insert(leadEvents).values({
      orgId,
      leadId: existing.lead.id,
      actorId: user.id,
      eventType: `visit_${body.outcome}`,
      summary: `Site visit marked ${body.outcome.replace(/_/g, " ")}${body.notes ? ` — ${body.notes}` : ""}`,
      metadata: { siteVisitId: visitId, outcome: body.outcome },
    });

    return {
      leadId: existing.lead.id,
      previousStage: existing.lead.stage,
      stageChanged,
    };
  });

  if (txRes.stageChanged) {
    await safeTriggerAutomations({
      orgId,
      trigger: "stage_changed",
      leadId: txRes.leadId,
      stageFrom: txRes.previousStage,
      stageTo: "visited",
    });
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "site_visit_outcome_updated",
    targetType: "site_visit",
    targetId: visitId,
    ipAddress,
    metadata: { outcome: body.outcome },
  });

  const rows = await db
    .select({
      visit: siteVisits,
      leadName: leads.fullName,
      leadStage: leads.stage,
      leadPhone: contacts.primaryPhoneE164,
      projectName: projects.name,
      assigneeName: users.name,
    })
    .from(siteVisits)
    .innerJoin(leads, eq(siteVisits.leadId, leads.id))
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .innerJoin(projects, eq(siteVisits.projectId, projects.id))
    .leftJoin(users, eq(siteVisits.assignedToId, users.id))
    .where(eq(siteVisits.id, visitId))
    .limit(1);

  const hydrated = await hydrateVisits(rows, orgId, user.role);
  return hydrated[0]!;
}

export async function submitVisitFeedbackService(
  user: AuthUserContext,
  visitId: string,
  body: z.infer<typeof createVisitFeedbackBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, agentIdOnly } = assertVisitsAccess(user);
  const db = getDb();

  const [visitRow] = await db
    .select({
      visit: siteVisits,
      leadOwnerId: leads.ownerId,
    })
    .from(siteVisits)
    .innerJoin(leads, eq(siteVisits.leadId, leads.id))
    .where(and(eq(siteVisits.id, visitId), eq(siteVisits.orgId, orgId)))
    .limit(1);

  if (!visitRow || (agentIdOnly && visitRow.leadOwnerId !== agentIdOnly)) {
    throw new AuthorizationError("Site visit not found", 404);
  }

  const [inserted] = await db.transaction(async (tx) => {
    const [fb] = await tx
      .insert(visitFeedback)
      .values({
        orgId,
        siteVisitId: visitId,
        leadId: visitRow.visit.leadId,
        rating: body.rating,
        interestLevel: body.interestLevel,
        notes: body.notes ?? null,
        submittedById: user.id,
      })
      .returning();

    await tx.insert(leadEvents).values({
      orgId,
      leadId: visitRow.visit.leadId,
      actorId: user.id,
      eventType: "visit_feedback",
      summary: `Post-visit feedback: ${body.rating}/5 · ${body.interestLevel}`,
      metadata: { siteVisitId: visitId, feedbackId: fb!.id, rating: body.rating },
    });

    return [fb!];
  });

  const [submitter] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "site_visit_feedback_added",
    targetType: "visit_feedback",
    targetId: inserted.id,
    ipAddress,
    metadata: { siteVisitId: visitId, rating: body.rating },
  });

  return {
    id: inserted.id,
    rating: inserted.rating,
    interestLevel: inserted.interestLevel,
    notes: inserted.notes,
    submittedByName: submitter?.name ?? null,
    createdAt: inserted.createdAt.toISOString(),
  };
}
