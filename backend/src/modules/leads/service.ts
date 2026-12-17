import { AuthorizationError, getLeadOwnerFilter, type AuthUserContext } from "../../middleware/authz.js";
import { safeTriggerAutomations } from "../../automation/index.js";
import { recordAuditLog } from "../audit/service.js";
import { releaseExpiredHolds } from "../inventory/holds.service.js";
import { findDuplicateCandidates } from "./dedupe.js";
import { maskEmail, maskPhone } from "./masking.js";
import {
  bulkUpdateLeadsTx,
  deleteLeadTask,
  insertLeadNote,
  insertLeadTask,
  insertLeadWithContact,
  mergeLeadsTx,
  recordReEnquiryEvent,
  updateLeadFieldsTx,
  updateLeadTask,
} from "./mutations.repository.js";
import { normalizePhoneE164 } from "./phone.js";
import {
  countLeadsSince,
  createSavedViewRow,
  deleteSavedViewRow,
  findLeadDetailById,
  findLeadOptions,
  findLeadsPaginated,
  getRevealQuotaStatus,
  listUserSavedViews,
} from "./repository.js";
import { computeRuleBasedLeadScore } from "./scoring.js";
import { serializeLeadForRole } from "./serializers.js";
import type { z } from "zod";
import { and, eq, gte } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { auditLogs } from "../../db/schema/index.js";
import type {
  bulkLeadsBodySchema,
  createLeadBodySchema,
  createSavedViewBodySchema,
  createTaskBodySchema,
  leadsSinceQuerySchema,
  listLeadsQuerySchema,
  mergeLeadBodySchema,
  updateLeadBodySchema,
  updateTaskBodySchema,
} from "./schemas.js";

function assertLeadAccess(user: AuthUserContext) {
  const filter = getLeadOwnerFilter(user);
  if (filter.mode === "forbidden" || !user.orgId) {
    throw new AuthorizationError(
      "Individual lead records are restricted for this role",
      403,
    );
  }
  return {
    orgId: user.orgId,
    ownerOnlyUserId: filter.mode === "owner_only" ? filter.ownerId : undefined,
    scope: filter.mode,
  };
}

async function assertLeadRecordAccessible(
  user: AuthUserContext,
  leadId: string,
) {
  const { orgId, ownerOnlyUserId } = assertLeadAccess(user);
  const detail = await findLeadDetailById(leadId, orgId);
  if (!detail) {
    throw new AuthorizationError("Lead not found", 404);
  }
  if (ownerOnlyUserId && detail.lead.ownerId !== ownerOnlyUserId) {
    throw new AuthorizationError("Lead not found", 404);
  }
  return { detail, orgId, ownerOnlyUserId };
}

export async function listLeadsService(
  user: AuthUserContext,
  query: z.infer<typeof listLeadsQuerySchema>,
) {
  const { orgId, ownerOnlyUserId, scope } = assertLeadAccess(user);
  const pageSize = query.pageSize ?? query.limit ?? 20;

  const { total, rows } = await findLeadsPaginated({
    orgId,
    ownerOnlyUserId,
    page: query.page,
    pageSize,
    q: query.q,
    stage: query.stage,
    source: query.source,
    campaignId: query.campaignId,
    projectId: query.projectId,
    ownerId: query.ownerId,
    unassigned: query.unassigned,
    locality: query.locality,
    tag: query.tag,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sortBy: query.sortBy,
    sortDir: query.sortDir,
  });

  return {
    role: user.role,
    scope,
    page: query.page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items: rows.map((row) => serializeLeadForRole(row, user.role)),
  };
}

export async function getLeadOptionsService(user: AuthUserContext) {
  const { orgId } = assertLeadAccess(user);
  return findLeadOptions(orgId);
}

export async function createLeadService(
  user: AuthUserContext,
  body: z.infer<typeof createLeadBodySchema>,
) {
  const { orgId, ownerOnlyUserId } = assertLeadAccess(user);
  if (
    user.role === "agent" &&
    body.ownerId !== undefined &&
    body.ownerId !== null &&
    body.ownerId !== user.id
  ) {
    throw new AuthorizationError(
      "Agents cannot assign leads to other users",
      403,
    );
  }
  const normalizedPhone = normalizePhoneE164(body.phone);
  const cleanEmail = body.email ? body.email.trim().toLowerCase() : null;

  const orgMatches = await findDuplicateCandidates({
    db: (await import("../../db/client.js")).getDb(),
    orgId,
    fullName: body.fullName,
    locality: body.locality ?? null,
    phoneE164: normalizedPhone,
    email: cleanEmail,
  });

  if (normalizedPhone || cleanEmail) {
    const exact = orgMatches.find(
      (c) => c.matchType === "exact_phone" || c.matchType === "exact_email",
    );
    if (exact) {
      if (ownerOnlyUserId && exact.ownerId !== ownerOnlyUserId) {
        throw new AuthorizationError(
          "Possible duplicate exists, ask a manager",
          409,
        );
      }
      await recordReEnquiryEvent({
        orgId,
        leadId: exact.leadId,
        actorId: user.id,
        source: body.source,
        note: body.note ?? null,
      });
      const existingDetail = await findLeadDetailById(exact.leadId, orgId);
      const item = serializeLeadForRole(
        {
          id: existingDetail!.lead.id,
          fullName: existingDetail!.lead.fullName,
          stage: existingDetail!.lead.stage,
          status: existingDetail!.lead.status,
          source: existingDetail!.lead.source,
          locality: existingDetail!.lead.locality,
          preferredLanguage: existingDetail!.lead.preferredLanguage,
          buyerType: existingDetail!.lead.buyerType,
          score: existingDetail!.lead.score,
          scoreBand: existingDetail!.lead.scoreBand,
          scoreReasons: existingDetail!.lead.scoreReasons,
          budgetMinInr: existingDetail!.lead.budgetMinInr,
          budgetMaxInr: existingDetail!.lead.budgetMaxInr,
          tags: existingDetail!.lead.tags,
          bookingDetailsPending: existingDetail!.lead.bookingDetailsPending,
          lostReason: existingDetail!.lead.lostReason,
          lostNote: existingDetail!.lead.lostNote,
          ownerId: existingDetail!.lead.ownerId,
          ownerName: existingDetail!.ownerName,
          projectId: existingDetail!.lead.projectId,
          projectName: existingDetail!.projectName,
          campaignId: existingDetail!.lead.campaignId,
          campaignName: existingDetail!.campaignName,
          lastActivityAt: existingDetail!.lead.lastActivityAt,
          createdAt: existingDetail!.lead.createdAt,
          contact: existingDetail!.contact,
        },
        user.role,
      );
      return { item, deduplicated: true, duplicateWarning: null };
    }
  }

  const hasHiddenFuzzy = Boolean(
    ownerOnlyUserId && orgMatches.some((c) => c.ownerId !== ownerOnlyUserId),
  );

  const now = new Date();
  const scored = computeRuleBasedLeadScore({
    budgetMinInr: body.budgetMinInr ?? null,
    budgetMaxInr: body.budgetMaxInr ?? null,
    source: body.source,
    stage: "new",
    tags: body.tags ?? [],
    notesText: body.note ?? null,
    createdAt: now,
    buyerType: body.buyerType,
  });

  const resolvedOwner =
    user.role === "agent" ? user.id : (body.ownerId ?? user.id);

  const leadId = await insertLeadWithContact({
    orgId,
    fullName: body.fullName,
    phoneE164: normalizedPhone,
    email: cleanEmail,
    locality: body.locality ?? null,
    projectId: body.projectId ?? null,
    source: body.source,
    preferredLanguage: body.preferredLanguage,
    buyerType: body.buyerType,
    budgetMinInr:
      body.budgetMinInr !== undefined && body.budgetMinInr !== null
        ? String(Math.round(body.budgetMinInr))
        : null,
    budgetMaxInr:
      body.budgetMaxInr !== undefined && body.budgetMaxInr !== null
        ? String(Math.round(body.budgetMaxInr))
        : null,
    ownerId: resolvedOwner,
    tags: body.tags ?? [],
    score: scored.score,
    scoreBand: scored.band,
    scoreReasons: scored.reasons,
    actorId: user.id,
    note: body.note ?? null,
  });

  const detail = await findLeadDetailById(leadId, orgId);
  await safeTriggerAutomations({
    orgId,
    trigger: "lead_created",
    leadId,
  });
  const refreshedDetail = await findLeadDetailById(leadId, orgId);
  return {
    deduplicated: false,
    duplicateWarning: hasHiddenFuzzy
      ? "Possible duplicate exists, ask a manager"
      : null,
    item: serializeLeadForRole(
      {
        id: refreshedDetail!.lead.id,
        fullName: refreshedDetail!.lead.fullName,
        stage: refreshedDetail!.lead.stage,
        status: refreshedDetail!.lead.status,
        source: refreshedDetail!.lead.source,
        locality: refreshedDetail!.lead.locality,
        preferredLanguage: refreshedDetail!.lead.preferredLanguage,
        buyerType: refreshedDetail!.lead.buyerType,
        score: refreshedDetail!.lead.score,
        scoreBand: refreshedDetail!.lead.scoreBand,
        scoreReasons: refreshedDetail!.lead.scoreReasons,
        budgetMinInr: refreshedDetail!.lead.budgetMinInr,
        budgetMaxInr: refreshedDetail!.lead.budgetMaxInr,
        tags: refreshedDetail!.lead.tags,
        bookingDetailsPending: refreshedDetail!.lead.bookingDetailsPending,
        lostReason: detail!.lead.lostReason,
        lostNote: detail!.lead.lostNote,
        ownerId: detail!.lead.ownerId,
        ownerName: detail!.ownerName,
        projectId: detail!.lead.projectId,
        projectName: detail!.projectName,
        campaignId: detail!.lead.campaignId,
        campaignName: detail!.campaignName,
        lastActivityAt: detail!.lead.lastActivityAt,
        createdAt: detail!.lead.createdAt,
        contact: detail!.contact,
      },
      user.role,
    ),
  };
}

export async function getLeadDetailService(
  user: AuthUserContext,
  leadId: string,
  ipAddress: string | null,
) {
  const { detail, orgId, ownerOnlyUserId } = await assertLeadRecordAccessible(
    user,
    leadId,
  );
  await releaseExpiredHolds(orgId);
  const refreshed = (await findLeadDetailById(leadId, orgId)) ?? detail;

  if (user.role === "agent") {
    const db = getDb();
    const cutoff = new Date(Date.now() - 10 * 60 * 1000);
    const [recent] = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(and(
        eq(auditLogs.orgId, orgId),
        eq(auditLogs.actorUserId, user.id),
        eq(auditLogs.action, "lead_viewed"),
        eq(auditLogs.targetType, "lead"),
        eq(auditLogs.targetId, leadId),
        gte(auditLogs.createdAt, cutoff),
      ))
      .limit(1);
    if (!recent) {
      await recordAuditLog({
        orgId,
        actorUserId: user.id,
        actorRole: user.role,
        action: "lead_viewed",
        targetType: "lead",
        targetId: leadId,
        ipAddress,
      }).catch(() => {});
    }
  }

  const allDuplicates = await findDuplicateCandidates({
    db: (await import("../../db/client.js")).getDb(),
    orgId,
    excludeLeadId: leadId,
    fullName: detail.lead.fullName,
    locality: detail.lead.locality,
    phoneE164: detail.contact.primaryPhoneE164,
    email: detail.contact.email,
  });
  const duplicates = ownerOnlyUserId
    ? allDuplicates.filter((d) => d.ownerId === ownerOnlyUserId)
    : allDuplicates;
  const hasHiddenDuplicates = Boolean(
    ownerOnlyUserId && allDuplicates.some((d) => d.ownerId !== ownerOnlyUserId),
  );

  const revealQuota = await getRevealQuotaStatus(user.id, orgId);

  const mapEvent = (e: (typeof detail.events)[number]) => ({
    id: e.id,
    eventType: e.eventType,
    summary: e.summary,
    actorName: e.actorName,
    metadata:
      e.metadata && typeof e.metadata === "object"
        ? (e.metadata as Record<string, unknown>)
        : null,
    createdAt: e.createdAt.toISOString(),
  });

  return {
    lead: serializeLeadForRole(
      {
        id: detail.lead.id,
        fullName: detail.lead.fullName,
        stage: detail.lead.stage,
        status: detail.lead.status,
        source: detail.lead.source,
        locality: detail.lead.locality,
        preferredLanguage: detail.lead.preferredLanguage,
        buyerType: detail.lead.buyerType,
        score: detail.lead.score,
        scoreBand: detail.lead.scoreBand,
        scoreReasons: detail.lead.scoreReasons,
        budgetMinInr: detail.lead.budgetMinInr,
        budgetMaxInr: detail.lead.budgetMaxInr,
        tags: detail.lead.tags,
        bookingDetailsPending: detail.lead.bookingDetailsPending,
        lostReason: detail.lead.lostReason,
        lostNote: detail.lead.lostNote,
        ownerId: detail.lead.ownerId,
        ownerName: detail.ownerName,
        projectId: detail.lead.projectId,
        projectName: detail.projectName,
        campaignId: detail.lead.campaignId,
        campaignName: detail.campaignName,
        lastActivityAt: detail.lead.lastActivityAt,
        createdAt: detail.lead.createdAt,
        contact: detail.contact,
      },
      user.role,
    ),
    attribution: {
      source: detail.lead.source,
      campaignName: detail.campaignName,
      adSet: detail.lead.adSet,
      creativeName: detail.creativeName,
      landingPageSlug: detail.landingPageSlug,
      utmSource: detail.lead.utmSource,
      utmMedium: detail.lead.utmMedium,
      utmCampaign: detail.lead.utmCampaign,
      utmContent: detail.lead.utmContent,
      utmTerm: detail.lead.utmTerm,
      fbclid: detail.lead.fbclid,
      gclid: detail.lead.gclid,
    },
    interestedPlots: refreshed.interestedPlots,
    heldUnits: refreshed.heldUnits.map((h) => ({
      holdId: h.holdId,
      assetType: h.assetType,
      assetId: h.assetId,
      unitCode: h.unitCode,
      projectId: h.projectId,
      projectName: h.projectName,
      areaSqft: h.areaSqft,
      totalPriceInr: h.totalPriceInr,
      expiresAt: h.expiresAt.toISOString(),
      canReleaseHold:
        user.role === "owner_admin" ||
        user.role === "manager" ||
        h.heldByUserId === user.id,
    })),
    serverNow: new Date().toISOString(),
    tasks: refreshed.tasks.map((t) => ({
      ...t,
      dueAt: t.dueAt.toISOString(),
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
    })),
    notes: detail.events.filter((e) => e.eventType === "note").map(mapEvent),
    timeline: detail.events.map(mapEvent),
    duplicatesCount: duplicates.length,
    restrictedDuplicateWarning: hasHiddenDuplicates
      ? "Possible duplicate exists, ask a manager"
      : null,
    consent: detail.consent
      ? {
          status: detail.consent.status,
          channel: detail.consent.channel,
          noticeText: detail.consent.noticeText,
          consentedAt: detail.consent.consentedAt.toISOString(),
        }
      : {
          status: "missing" as const,
          channel: null,
          noticeText: null,
          consentedAt: null,
        },
    revealQuota,
  };
}

export async function updateLeadService(
  user: AuthUserContext,
  leadId: string,
  body: z.infer<typeof updateLeadBodySchema>,
  ipAddress: string | null,
) {
  const { detail, orgId } = await assertLeadRecordAccessible(user, leadId);

  if (body.stage === "booked") {
    throw new AuthorizationError(
      "Stage 'booked' can only be set by completing a booking via the booking flow (Inventory, Lead Detail, or Pipeline Booking Wizard)",
      400,
    );
  }

  if (body.stage === "lost" && (!body.lostReason || !body.lostReason.trim())) {
    throw new AuthorizationError(
      "A reason is required when marking a lead as Lost",
      400,
    );
  }

  if (
    body.ownerId !== undefined &&
    user.role === "agent" &&
    body.ownerId !== user.id
  ) {
    throw new AuthorizationError(
      "Agents cannot reassign leads to another advisor",
      403,
    );
  }

  const nextStage = body.stage ?? detail.lead.stage;
  const nextStatus =
    nextStage === "booked"
      ? "won"
      : nextStage === "lost"
        ? "lost"
        : "active";

  const nextBudgetMin =
    body.budgetMinInr !== undefined
      ? body.budgetMinInr
      : detail.lead.budgetMinInr
        ? Number(detail.lead.budgetMinInr)
        : null;
  const nextBudgetMax =
    body.budgetMaxInr !== undefined
      ? body.budgetMaxInr
      : detail.lead.budgetMaxInr
        ? Number(detail.lead.budgetMaxInr)
        : null;
  const nextTags = body.tags ?? detail.lead.tags;
  const nextFirstResponseAt =
    detail.lead.firstResponseAt ??
    (nextStage !== "new" ? new Date() : null);

  const scored = computeRuleBasedLeadScore({
    budgetMinInr: nextBudgetMin,
    budgetMaxInr: nextBudgetMax,
    source: detail.lead.source,
    stage: nextStage,
    tags: nextTags,
    createdAt: detail.lead.createdAt,
    firstResponseAt: nextFirstResponseAt,
    buyerType: body.buyerType ?? detail.lead.buyerType,
  });

  const eventsToAdd: {
    orgId: string;
    leadId: string;
    actorId: string;
    eventType: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }[] = [];

  if (body.stage && body.stage !== detail.lead.stage) {
    eventsToAdd.push({
      orgId,
      leadId,
      actorId: user.id,
      eventType: "stage_changed",
      summary: `Stage changed from ${detail.lead.stage} to ${body.stage}${body.lostReason ? ` (${body.lostReason})` : ""}`,
      metadata: {
        from: detail.lead.stage,
        to: body.stage,
        lostReason: body.lostReason ?? null,
      },
    });
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "stage_change",
      targetType: "lead",
      targetId: leadId,
      reason: body.lostReason ?? null,
      ipAddress,
      metadata: { from: detail.lead.stage, to: body.stage },
    });
  }

  if (body.ownerId !== undefined && body.ownerId !== detail.lead.ownerId) {
    eventsToAdd.push({
      orgId,
      leadId,
      actorId: user.id,
      eventType: "assigned",
      summary: "Lead owner reassigned",
      metadata: { from: detail.lead.ownerId, to: body.ownerId },
    });
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "assignment",
      targetType: "lead",
      targetId: leadId,
      ipAddress,
      metadata: { from: detail.lead.ownerId, to: body.ownerId },
    });
  }

  const contactPatch: Record<string, unknown> = {};
  if (body.fullName !== undefined) contactPatch.fullName = body.fullName;
  if (body.locality !== undefined) contactPatch.locality = body.locality;
  if (body.preferredLanguage !== undefined) {
    contactPatch.preferredLanguage = body.preferredLanguage;
  }
  if (body.phone !== undefined) {
    contactPatch.primaryPhoneE164 = normalizePhoneE164(body.phone);
  }
  if (body.email !== undefined) {
    contactPatch.email = body.email ? body.email.trim().toLowerCase() : null;
  }

  await updateLeadFieldsTx({
    orgId,
    leadId,
    contactId: detail.contact.id,
    contactPatch,
    leadPatch: {
      ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
      ...(body.locality !== undefined ? { locality: body.locality } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
      ...(body.preferredLanguage !== undefined
        ? { preferredLanguage: body.preferredLanguage }
        : {}),
      ...(body.buyerType !== undefined ? { buyerType: body.buyerType } : {}),
      ...(body.budgetMinInr !== undefined
        ? {
            budgetMinInr:
              body.budgetMinInr !== null
                ? String(Math.round(body.budgetMinInr))
                : null,
          }
        : {}),
      ...(body.budgetMaxInr !== undefined
        ? {
            budgetMaxInr:
              body.budgetMaxInr !== null
                ? String(Math.round(body.budgetMaxInr))
                : null,
          }
        : {}),
      ...(body.stage !== undefined
        ? {
            stage: body.stage,
            status: nextStatus,
            bookingDetailsPending: false,
            lostReason:
              body.stage === "lost" ? (body.lostReason?.trim() ?? null) : null,
            lostNote:
              body.stage === "lost" ? (body.lostNote?.trim() ?? null) : null,
          }
        : {}),
      ...(body.ownerId !== undefined ? { ownerId: body.ownerId } : {}),
      ...(body.tags !== undefined ? { tags: body.tags } : {}),
      firstResponseAt: nextFirstResponseAt,
      lastActivityAt: new Date(),
      score: scored.score,
      scoreBand: scored.band,
      scoreReasons: scored.reasons,
    },
    eventsToAdd,
  });

  if (body.stage && body.stage !== detail.lead.stage) {
    await safeTriggerAutomations({
      orgId,
      trigger: "stage_changed",
      leadId,
      stageFrom: detail.lead.stage,
      stageTo: body.stage,
    });
  }

  return getLeadDetailService(user, leadId, ipAddress);
}

export async function bulkLeadsService(
  user: AuthUserContext,
  body: z.infer<typeof bulkLeadsBodySchema>,
  ipAddress: string | null,
) {
  const { orgId, ownerOnlyUserId } = assertLeadAccess(user);

  if (body.action === "assign") {
    if (user.role === "agent") {
      throw new AuthorizationError(
        "Agents cannot bulk-reassign leads",
        403,
      );
    }
    if (!body.ownerId) {
      throw new AuthorizationError("ownerId is required for bulk assign", 400);
    }
  }

  if (body.action === "change_stage") {
    if (!body.stage) {
      throw new AuthorizationError("stage is required for bulk stage change", 400);
    }
    if (body.stage === "booked") {
      throw new AuthorizationError(
        "Stage 'booked' can only be set by completing a booking via the booking flow",
        400,
      );
    }
    if (body.stage === "lost" && (!body.lostReason || !body.lostReason.trim())) {
      throw new AuthorizationError(
        "A reason is required when marking leads as Lost",
        400,
      );
    }
  }

  if (body.action === "add_tag" && !body.tag) {
    throw new AuthorizationError("tag is required", 400);
  }

  const uniqueIds = Array.from(new Set(body.leadIds));
  let scopedLeadIds = uniqueIds;
  if (ownerOnlyUserId) {
    const db = (await import("../../db/client.js")).getDb();
    const { and, eq, inArray } = await import("drizzle-orm");
    const { leads } = await import("../../db/schema/index.js");
    const owned = await db
      .select({ id: leads.id })
      .from(leads)
      .where(
        and(
          eq(leads.orgId, orgId),
          eq(leads.ownerId, ownerOnlyUserId),
          inArray(leads.id, uniqueIds),
        ),
      );
    scopedLeadIds = owned.map((r) => r.id);
    if (scopedLeadIds.length !== uniqueIds.length) {
      throw new AuthorizationError(
        "You may only perform bulk actions on leads assigned to you",
        403,
      );
    }
  }

  const updatedCount = await bulkUpdateLeadsTx({
    leadIds: scopedLeadIds,
    orgId,
    actorId: user.id,
    action: body.action,
    ownerId: body.ownerId,
    stage: body.stage,
    lostReason: body.lostReason?.trim(),
    lostNote: body.lostNote?.trim(),
    tag: body.tag,
  });

  if (body.action === "change_stage" && body.stage) {
    for (const id of scopedLeadIds) {
      await safeTriggerAutomations({
        orgId,
        trigger: "stage_changed",
        leadId: id,
        stageTo: body.stage,
      });
    }
  }

  if (body.action === "assign" || body.action === "change_stage") {
    await recordAuditLog({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: body.action === "assign" ? "assignment" : "stage_change",
      targetType: "lead_bulk",
      reason: body.lostReason ?? null,
      ipAddress,
      metadata: { count: updatedCount, leadIds: scopedLeadIds },
    });
  }

  return { updatedCount };
}

export async function revealLeadContactService(
  user: AuthUserContext,
  leadId: string,
  reason: string | undefined,
  ipAddress: string | null,
) {
  const { detail, orgId } = await assertLeadRecordAccessible(user, leadId);
  const quota = await getRevealQuotaStatus(user.id, orgId);

  if (quota.remainingToday <= 0) {
    throw new AuthorizationError(
      `Daily contact reveal limit (${quota.dailyLimit}/day) reached`,
      429,
    );
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "reveal",
    targetType: "lead",
    targetId: leadId,
    reason: reason?.trim() || "Advisor clicked Reveal contact",
    ipAddress,
  });

  const db = (await import("../../db/client.js")).getDb();
  const { leadEvents } = await import("../../db/schema/index.js");
  await db.insert(leadEvents).values({
    orgId,
    leadId,
    actorId: user.id,
    eventType: "reveal",
    summary: `Contact revealed${reason?.trim() ? `: ${reason.trim()}` : ""}`,
  });

  const usedToday = quota.usedToday + 1;
  return {
    phone: detail.contact.primaryPhoneE164,
    email: detail.contact.email,
    usedToday,
    dailyLimit: quota.dailyLimit,
    remainingToday: Math.max(0, quota.dailyLimit - usedToday),
  };
}

export async function addLeadNoteService(
  user: AuthUserContext,
  leadId: string,
  body: string,
) {
  const { orgId } = await assertLeadRecordAccessible(user, leadId);
  const evt = await insertLeadNote({
    orgId,
    leadId,
    actorId: user.id,
    body,
  });
  return {
    id: evt.id,
    eventType: evt.eventType,
    summary: evt.summary,
    actorName: null,
    metadata:
      evt.metadata && typeof evt.metadata === "object"
        ? (evt.metadata as Record<string, unknown>)
        : null,
    createdAt: evt.createdAt.toISOString(),
  };
}

export async function listLeadTasksService(
  user: AuthUserContext,
  leadId: string,
) {
  const { detail } = await assertLeadRecordAccessible(user, leadId);
  return detail.tasks.map((t) => ({
    ...t,
    dueAt: t.dueAt.toISOString(),
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    createdAt: t.createdAt.toISOString(),
  }));
}

export async function createLeadTaskService(
  user: AuthUserContext,
  leadId: string,
  body: z.infer<typeof createTaskBodySchema>,
) {
  const { detail, orgId } = await assertLeadRecordAccessible(user, leadId);
  const assignedToId =
    user.role === "agent"
      ? user.id
      : (body.assignedToId ?? detail.lead.ownerId ?? user.id);

  const created = await insertLeadTask({
    orgId,
    leadId,
    assignedToId,
    createdById: user.id,
    title: body.title,
    description: body.description ?? null,
    taskType: body.taskType,
    dueAt: new Date(body.dueAt),
  });

  return {
    ...created,
    assignedToName: null,
    dueAt: created.dueAt.toISOString(),
    completedAt: created.completedAt ? created.completedAt.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateLeadTaskService(
  user: AuthUserContext,
  leadId: string,
  taskId: string,
  body: z.infer<typeof updateTaskBodySchema>,
) {
  const { orgId } = await assertLeadRecordAccessible(user, leadId);
  const updated = await updateLeadTask({
    orgId,
    leadId,
    taskId,
    actorId: user.id,
    patch: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.dueAt !== undefined ? { dueAt: new Date(body.dueAt) } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });

  if (!updated) {
    throw new AuthorizationError("Task not found", 404);
  }

  return {
    ...updated,
    assignedToName: null,
    dueAt: updated.dueAt.toISOString(),
    completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function deleteLeadTaskService(
  user: AuthUserContext,
  leadId: string,
  taskId: string,
) {
  await assertLeadRecordAccessible(user, leadId);
  const removed = await deleteLeadTask(leadId, taskId);
  if (!removed) {
    throw new AuthorizationError("Task not found", 404);
  }
  return { ok: true };
}

export async function getLeadDuplicatesService(
  user: AuthUserContext,
  leadId: string,
) {
  const { detail, orgId, ownerOnlyUserId } = await assertLeadRecordAccessible(
    user,
    leadId,
  );
  const allCandidates = await findDuplicateCandidates({
    db: (await import("../../db/client.js")).getDb(),
    orgId,
    excludeLeadId: leadId,
    fullName: detail.lead.fullName,
    locality: detail.lead.locality,
    phoneE164: detail.contact.primaryPhoneE164,
    email: detail.contact.email,
  });

  const candidates = ownerOnlyUserId
    ? allCandidates.filter((c) => c.ownerId === ownerOnlyUserId)
    : allCandidates;
  const hasRestricted = Boolean(
    ownerOnlyUserId && allCandidates.some((c) => c.ownerId !== ownerOnlyUserId),
  );

  const canSeeRaw = user.role === "owner_admin" || user.role === "manager";
  return {
    items: candidates.map((c) => ({
      leadId: c.leadId,
      fullName: c.fullName,
      maskedPhone: maskPhone(c.primaryPhoneE164),
      phone: canSeeRaw ? c.primaryPhoneE164 : null,
      maskedEmail: maskEmail(c.email),
      email: canSeeRaw ? c.email : null,
      locality: c.locality,
      projectId: c.projectId,
      budgetMinInr: c.budgetMinInr ? Number(c.budgetMinInr) : null,
      budgetMaxInr: c.budgetMaxInr ? Number(c.budgetMaxInr) : null,
      preferredLanguage: c.preferredLanguage,
      buyerType: c.buyerType,
      ownerId: c.ownerId,
      stage: c.stage,
      createdAt: c.createdAt.toISOString(),
      matchType: c.matchType,
      similarityScore: c.similarityScore,
    })),
    restrictedWarning: hasRestricted
      ? "Possible duplicate exists, ask a manager"
      : null,
  };
}

export async function mergeLeadService(
  user: AuthUserContext,
  primaryLeadId: string,
  body: z.infer<typeof mergeLeadBodySchema>,
  ipAddress: string | null,
) {
  assertLeadAccess(user);
  if (primaryLeadId === body.duplicateLeadId) {
    throw new AuthorizationError("Cannot merge a lead with itself", 400);
  }

  const { detail: primary, orgId } = await assertLeadRecordAccessible(
    user,
    primaryLeadId,
  );
  const { detail: dup } = await assertLeadRecordAccessible(
    user,
    body.duplicateLeadId,
  );

  const pick = <T>(choice: "primary" | "duplicate", a: T, b: T): T =>
    choice === "duplicate" ? b : a;

  const chosenName = pick(
    body.fieldChoices.fullName,
    primary.lead.fullName,
    dup.lead.fullName,
  );
  const chosenLocality = pick(
    body.fieldChoices.locality,
    primary.lead.locality,
    dup.lead.locality,
  );
  const chosenPhone = pick(
    body.fieldChoices.phone,
    primary.contact.primaryPhoneE164,
    dup.contact.primaryPhoneE164,
  );
  const chosenEmail = pick(
    body.fieldChoices.email,
    primary.contact.email,
    dup.contact.email,
  );
  const chosenLang = pick(
    body.fieldChoices.preferredLanguage,
    primary.lead.preferredLanguage,
    dup.lead.preferredLanguage,
  );

  await mergeLeadsTx({
    orgId,
    primaryLeadId,
    primaryContactId: primary.contact.id,
    duplicateLeadId: body.duplicateLeadId,
    duplicateContactId: dup.contact.id,
    actorId: user.id,
    winningContactValues: {
      fullName: chosenName,
      primaryPhoneE164: chosenPhone,
      email: chosenEmail,
      locality: chosenLocality,
      preferredLanguage: chosenLang,
    },
    winningLeadValues: {
      fullName: chosenName,
      locality: chosenLocality,
      projectId: pick(
        body.fieldChoices.projectId,
        primary.lead.projectId,
        dup.lead.projectId,
      ),
      budgetMinInr: pick(
        body.fieldChoices.budget,
        primary.lead.budgetMinInr,
        dup.lead.budgetMinInr,
      ),
      budgetMaxInr: pick(
        body.fieldChoices.budget,
        primary.lead.budgetMaxInr,
        dup.lead.budgetMaxInr,
      ),
      preferredLanguage: chosenLang,
      buyerType: pick(
        body.fieldChoices.buyerType,
        primary.lead.buyerType,
        dup.lead.buyerType,
      ),
      ownerId: pick(
        body.fieldChoices.ownerId,
        primary.lead.ownerId,
        dup.lead.ownerId,
      ),
    },
    mergedTags: Array.from(new Set([...primary.lead.tags, ...dup.lead.tags])),
    mergedPlotIds: Array.from(
      new Set([
        ...primary.lead.interestedPlotIds,
        ...dup.lead.interestedPlotIds,
      ]),
    ),
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "lead_merged",
    targetType: "lead",
    targetId: primaryLeadId,
    ipAddress,
    metadata: { duplicateLeadId: body.duplicateLeadId },
  });

  return getLeadDetailService(user, primaryLeadId, ipAddress);
}

export async function listSavedViewsService(user: AuthUserContext) {
  const { orgId } = assertLeadAccess(user);
  const rows = await listUserSavedViews(user.id, orgId);
  return {
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      isShared: row.isShared,
      isOwner: row.userId === user.id,
      filtersJson: row.filtersJson,
      columnsJson: row.columnsJson,
      sortJson: row.sortJson,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function createSavedViewService(
  user: AuthUserContext,
  body: z.infer<typeof createSavedViewBodySchema>,
) {
  const { orgId } = assertLeadAccess(user);
  const canShare = user.role === "owner_admin" || user.role === "manager";
  if (!canShare && body.isShared) {
    throw new AuthorizationError(
      "Only owners and managers can create shared views",
      403,
    );
  }
  const created = await createSavedViewRow({
    orgId,
    userId: user.id,
    name: body.name,
    isShared: canShare ? body.isShared : false,
    filtersJson: body.filtersJson,
    columnsJson: body.columnsJson,
    sortJson: body.sortJson,
  });
  return {
    id: created.id,
    name: created.name,
    isShared: created.isShared,
    isOwner: true,
    filtersJson: created.filtersJson,
    columnsJson: created.columnsJson,
    sortJson: created.sortJson,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteSavedViewService(
  user: AuthUserContext,
  viewId: string,
) {
  const { orgId } = assertLeadAccess(user);
  const removed = await deleteSavedViewRow(viewId, user.id, orgId);
  if (!removed) {
    throw new AuthorizationError("Saved view not found or not owned by you", 404);
  }
  return { ok: true };
}

export async function getLeadsSinceService(
  user: AuthUserContext,
  query: z.infer<typeof leadsSinceQuerySchema>,
) {
  const { orgId, ownerOnlyUserId } = assertLeadAccess(user);
  const since = new Date(query.ts);
  if (Number.isNaN(since.getTime())) {
    throw new AuthorizationError("Invalid timestamp parameter", 400);
  }
  const newCount = await countLeadsSince({
    orgId,
    since,
    ownerOnlyUserId,
  });
  return {
    count: newCount,
    serverNow: new Date().toISOString(),
  };
}
