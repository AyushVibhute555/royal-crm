import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  bookings,
  capiEvents,
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  leadEvents,
  leads,
  siteVisits,
  tasks,
  visitFeedback,
} from "../../db/schema/index.js";
import { maybeRecordSimulatedCapiEventTx } from "../../integrations/capi/index.js";

export async function insertLeadWithContact(params: {
  orgId: string;
  fullName: string;
  phoneE164: string | null;
  email: string | null;
  locality: string | null;
  projectId: string | null;
  source: NonNullable<typeof leads.$inferInsert.source>;
  preferredLanguage: "en" | "kn" | "hi";
  buyerType: "end_user" | "investor" | "nri" | "weekend_home";
  budgetMinInr: string | null;
  budgetMaxInr: string | null;
  ownerId: string | null;
  tags: string[];
  score: number;
  scoreBand: "hot" | "warm" | "cold";
  scoreReasons: string[];
  actorId: string;
  note: string | null;
}) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [contact] = await tx
      .insert(contacts)
      .values({
        orgId: params.orgId,
        fullName: params.fullName,
        primaryPhoneE164: params.phoneE164,
        email: params.email,
        locality: params.locality,
        preferredLanguage: params.preferredLanguage,
        isDemoSeed: false,
      })
      .returning();

    await tx.insert(contactIdentities).values({
      orgId: params.orgId,
      contactId: contact!.id,
      phoneE164: params.phoneE164,
      waId: params.phoneE164 ? params.phoneE164.replace("+", "") : null,
    });

    const [lead] = await tx
      .insert(leads)
      .values({
        orgId: params.orgId,
        contactId: contact!.id,
        projectId: params.projectId,
        ownerId: params.ownerId,
        fullName: params.fullName,
        budgetMinInr: params.budgetMinInr,
        budgetMaxInr: params.budgetMaxInr,
        preferredLanguage: params.preferredLanguage,
        locality: params.locality,
        buyerType: params.buyerType,
        stage: "new",
        status: "active",
        source: params.source,
        tags: params.tags,
        score: params.score,
        scoreBand: params.scoreBand,
        scoreReasons: params.scoreReasons,
        isDemoSeed: false,
      })
      .returning();

    await tx.insert(consentRecords).values({
      orgId: params.orgId,
      contactId: contact!.id,
      leadId: lead!.id,
      source: params.source,
      channel: "crm_manual",
      purpose: "enquiry_contact",
      noticeVersion: "v1.0-2026",
      noticeText: "Consent recorded by CRM advisor at lead creation.",
    });

    await tx.insert(leadEvents).values({
      orgId: params.orgId,
      leadId: lead!.id,
      actorId: params.actorId,
      eventType: "created",
      summary: `Lead created manually (${params.source})`,
      metadata: { source: params.source },
    });

    if (params.note) {
      await tx.insert(leadEvents).values({
        orgId: params.orgId,
        leadId: lead!.id,
        actorId: params.actorId,
        eventType: "note",
        summary: params.note,
        metadata: { body: params.note },
      });
    }

    return lead!.id;
  });
}

export async function recordReEnquiryEvent(params: {
  orgId: string;
  leadId: string;
  actorId: string;
  source: string;
  note: string | null;
}) {
  const db = getDb();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ lastActivityAt: now, updatedAt: now })
      .where(eq(leads.id, params.leadId));

    await tx.insert(leadEvents).values({
      orgId: params.orgId,
      leadId: params.leadId,
      actorId: params.actorId,
      eventType: "re_enquired",
      summary: `Re-enquired via ${params.source}${params.note ? `: ${params.note}` : ""}`,
      metadata: { source: params.source, note: params.note },
    });
  });
}

export async function updateLeadFieldsTx(params: {
  orgId: string;
  leadId: string;
  contactId: string;
  leadPatch: Partial<typeof leads.$inferInsert>;
  contactPatch: Partial<typeof contacts.$inferInsert>;
  eventsToAdd: (typeof leadEvents.$inferInsert)[];
}) {
  const db = getDb();
  await db.transaction(async (tx) => {
    if (Object.keys(params.contactPatch).length > 0) {
      await tx
        .update(contacts)
        .set({ ...params.contactPatch, updatedAt: new Date() })
        .where(eq(contacts.id, params.contactId));
    }

    await tx
      .update(leads)
      .set({ ...params.leadPatch, updatedAt: new Date() })
      .where(eq(leads.id, params.leadId));

    if (params.eventsToAdd.length > 0) {
      await tx.insert(leadEvents).values(params.eventsToAdd);
    }

    if (params.leadPatch.stage) {
      await maybeRecordSimulatedCapiEventTx(tx, {
        orgId: params.orgId,
        leadId: params.leadId,
        stage: params.leadPatch.stage,
      });
    }
  });
}

export async function bulkUpdateLeadsTx(params: {
  leadIds: string[];
  orgId: string;
  actorId: string;
  action: "assign" | "change_stage" | "add_tag";
  ownerId?: string;
  stage?: typeof leads.$inferInsert.stage;
  lostReason?: string;
  lostNote?: string;
  tag?: string;
}) {
  const db = getDb();
  const now = new Date();
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: leads.id, tags: leads.tags })
      .from(leads)
      .where(and(eq(leads.orgId, params.orgId), inArray(leads.id, params.leadIds)));

    if (existing.length === 0) {
      return 0;
    }

    for (const row of existing) {
      if (params.action === "assign" && params.ownerId) {
        await tx
          .update(leads)
          .set({ ownerId: params.ownerId, updatedAt: now })
          .where(eq(leads.id, row.id));
        await tx.insert(leadEvents).values({
          orgId: params.orgId,
          leadId: row.id,
          actorId: params.actorId,
          eventType: "assigned",
          summary: "Owner updated via bulk action",
          metadata: { ownerId: params.ownerId },
        });
      } else if (params.action === "change_stage" && params.stage) {
        const status =
          params.stage === "booked"
            ? "won"
            : params.stage === "lost"
              ? "lost"
              : "active";
        await tx
          .update(leads)
          .set({
            stage: params.stage,
            status,
            bookingDetailsPending: params.stage === "booked",
            lostReason: params.stage === "lost" ? params.lostReason ?? null : null,
            lostNote: params.stage === "lost" ? params.lostNote ?? null : null,
            lastActivityAt: now,
            updatedAt: now,
          })
          .where(eq(leads.id, row.id));
        await tx.insert(leadEvents).values({
          orgId: params.orgId,
          leadId: row.id,
          actorId: params.actorId,
          eventType: "stage_changed",
          summary: `Stage changed to ${params.stage} (bulk)${params.lostReason ? ` — ${params.lostReason}` : ""}`,
          metadata: { stage: params.stage, lostReason: params.lostReason },
        });
        await maybeRecordSimulatedCapiEventTx(tx, {
          orgId: params.orgId,
          leadId: row.id,
          stage: params.stage,
        });
      } else if (params.action === "add_tag" && params.tag) {
        const nextTags = Array.from(new Set([...(row.tags ?? []), params.tag]));
        await tx
          .update(leads)
          .set({ tags: nextTags, updatedAt: now })
          .where(eq(leads.id, row.id));
      }
    }
    return existing.length;
  });
}

export async function insertLeadNote(params: {
  orgId: string;
  leadId: string;
  actorId: string;
  body: string;
}) {
  const db = getDb();
  const now = new Date();
  return db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({ lastActivityAt: now, updatedAt: now })
      .where(eq(leads.id, params.leadId));
    const [evt] = await tx
      .insert(leadEvents)
      .values({
        orgId: params.orgId,
        leadId: params.leadId,
        actorId: params.actorId,
        eventType: "note",
        summary: params.body,
        metadata: { body: params.body },
      })
      .returning();
    return evt!;
  });
}

export async function insertLeadTask(params: {
  orgId: string;
  leadId: string;
  assignedToId: string | null;
  createdById: string;
  title: string;
  description: string | null;
  taskType: string;
  dueAt: Date;
}) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(tasks)
      .values({
        orgId: params.orgId,
        leadId: params.leadId,
        assignedToId: params.assignedToId,
        createdById: params.createdById,
        title: params.title,
        description: params.description,
        taskType: params.taskType,
        dueAt: params.dueAt,
        status: "open",
      })
      .returning();

    await tx.insert(leadEvents).values({
      orgId: params.orgId,
      leadId: params.leadId,
      actorId: params.createdById,
      eventType: "task_created",
      summary: `Task created: ${params.title}`,
      metadata: { taskId: created!.id },
    });

    return created!;
  });
}

export async function updateLeadTask(params: {
  orgId: string;
  leadId: string;
  taskId: string;
  actorId: string;
  patch: {
    title?: string;
    description?: string | null;
    dueAt?: Date;
    status?: "open" | "completed" | "cancelled";
  };
}) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const completedAt =
      params.patch.status === "completed"
        ? new Date()
        : params.patch.status === "open"
          ? null
          : undefined;

    const [updated] = await tx
      .update(tasks)
      .set({
        ...params.patch,
        ...(completedAt !== undefined ? { completedAt } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, params.taskId), eq(tasks.leadId, params.leadId)))
      .returning();

    if (!updated) {
      return null;
    }

    if (params.patch.status === "completed") {
      await tx.insert(leadEvents).values({
        orgId: params.orgId,
        leadId: params.leadId,
        actorId: params.actorId,
        eventType: "task_completed",
        summary: `Completed task: ${updated.title}`,
        metadata: { taskId: updated.id },
      });
    }

    return updated;
  });
}

export async function deleteLeadTask(leadId: string, taskId: string) {
  const db = getDb();
  const [deleted] = await db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.leadId, leadId)))
    .returning({ id: tasks.id });
  return Boolean(deleted);
}

export async function mergeLeadsTx(params: {
  orgId: string;
  primaryLeadId: string;
  primaryContactId: string;
  duplicateLeadId: string;
  duplicateContactId: string;
  actorId: string;
  winningLeadValues: Partial<typeof leads.$inferInsert>;
  winningContactValues: Partial<typeof contacts.$inferInsert>;
  mergedTags: string[];
  mergedPlotIds: string[];
}) {
  const db = getDb();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(contacts)
      .set({ ...params.winningContactValues, updatedAt: now })
      .where(eq(contacts.id, params.primaryContactId));

    await tx
      .update(leads)
      .set({
        ...params.winningLeadValues,
        tags: params.mergedTags,
        interestedPlotIds: params.mergedPlotIds,
        lastActivityAt: now,
        updatedAt: now,
      })
      .where(eq(leads.id, params.primaryLeadId));

    // Re-parent timeline and related records from duplicate lead to primary lead
    await tx
      .update(leadEvents)
      .set({ leadId: params.primaryLeadId })
      .where(eq(leadEvents.leadId, params.duplicateLeadId));

    await tx
      .update(tasks)
      .set({ leadId: params.primaryLeadId })
      .where(eq(tasks.leadId, params.duplicateLeadId));

    await tx
      .update(siteVisits)
      .set({ leadId: params.primaryLeadId })
      .where(eq(siteVisits.leadId, params.duplicateLeadId));

    await tx
      .update(visitFeedback)
      .set({ leadId: params.primaryLeadId })
      .where(eq(visitFeedback.leadId, params.duplicateLeadId));

    await tx
      .update(conversations)
      .set({
        leadId: params.primaryLeadId,
        contactId: params.primaryContactId,
      })
      .where(eq(conversations.leadId, params.duplicateLeadId));

    await tx
      .update(bookings)
      .set({ leadId: params.primaryLeadId })
      .where(eq(bookings.leadId, params.duplicateLeadId));

    await tx
      .update(consentRecords)
      .set({
        leadId: params.primaryLeadId,
        contactId: params.primaryContactId,
      })
      .where(eq(consentRecords.leadId, params.duplicateLeadId));

    await tx
      .update(capiEvents)
      .set({ leadId: params.primaryLeadId })
      .where(eq(capiEvents.leadId, params.duplicateLeadId));

    if (params.duplicateContactId !== params.primaryContactId) {
      await tx
        .update(contactIdentities)
        .set({ contactId: params.primaryContactId })
        .where(eq(contactIdentities.contactId, params.duplicateContactId));
    }

    await tx.insert(leadEvents).values({
      orgId: params.orgId,
      leadId: params.primaryLeadId,
      actorId: params.actorId,
      eventType: "merged",
      summary: "Merged duplicate lead profile and combined timeline",
      metadata: { duplicateLeadId: params.duplicateLeadId },
    });

    await tx.delete(leads).where(eq(leads.id, params.duplicateLeadId));
    if (params.duplicateContactId !== params.primaryContactId) {
      await tx
        .delete(contacts)
        .where(eq(contacts.id, params.duplicateContactId));
    }
  });
}
