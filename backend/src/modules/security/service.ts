import { and, desc, eq, gte, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  auditLogs,
  automationRuns,
  bookings,
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  inventoryHolds,
  leadEvents,
  leads,
  messages,
  sessions,
  settings,
  siteVisits,
  tasks,
  users,
  visitFeedback,
  dataRequests,
  integrationEvents,
  capiEvents,
  documents,
  eventRegistrations,
  savedViews,
  notifications,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";

function requireOwner(user: AuthUserContext) {
  if (user.role !== "owner_admin") {
    throw new AuthorizationError("Insufficient permissions", 403);
  }
}

function requireSecurityRead(user: AuthUserContext) {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError("Insufficient permissions", 403);
  }
}

export async function listSessions(user: AuthUserContext) {
  requireOwner(user);
  if (!user.orgId) return [];
  const db = getDb();
  const rows = await db
    .select({
      id: sessions.id,
      userId: users.id,
      userName: users.name,
      email: users.email,
      role: users.role,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(users.orgId, user.orgId!))
    .orderBy(desc(sessions.createdAt));
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));
}

export async function revokeSession(user: AuthUserContext, sessionId: string, reason: string) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: sessions.id, userId: sessions.userId })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.id, sessionId), eq(users.orgId, user.orgId!)))
      .limit(1);
    if (!row) throw new AuthorizationError("Session not found", 404);
    await tx.delete(sessions).where(eq(sessions.id, sessionId));
  });
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "session_revoke",
    targetType: "session",
    targetId: sessionId,
    reason,
  });
  return { revoked: true };
}

export async function revokeAllSessions(user: AuthUserContext, userId: string, reason: string) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [target] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, userId), eq(users.orgId, user.orgId!))).limit(1);
  if (!target) throw new AuthorizationError("User not found", 404);
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "session_revoke",
    targetType: "user",
    targetId: userId,
    reason,
  });
  return { revoked: true };
}

export async function listConsentLedger(user: AuthUserContext, query: {
  purpose?: "enquiry_contact" | "marketing_updates";
  status?: "granted" | "revoked" | "legacy_unverified";
  channel?: string;
  source?: string;
  limit: number;
}) {
  requireSecurityRead(user);
  if (!user.orgId) return { items: [] };
  const db = getDb();
  const rows = await db
    .select({
      id: consentRecords.id,
      purpose: consentRecords.purpose,
      status: consentRecords.status,
      channel: consentRecords.channel,
      source: consentRecords.source,
      noticeVersion: consentRecords.noticeVersion,
      noticeHash: consentRecords.noticeHash,
      consentedAt: consentRecords.consentedAt,
      userAgent: consentRecords.userAgent,
    })
    .from(consentRecords)
    .where(and(
      eq(consentRecords.orgId, user.orgId!),
      query.purpose ? eq(consentRecords.purpose, query.purpose) : undefined,
      query.status ? eq(consentRecords.status, query.status) : undefined,
      query.channel ? eq(consentRecords.channel, query.channel) : undefined,
      query.source ? eq(consentRecords.source, query.source) : undefined,
    ))
    .orderBy(desc(consentRecords.consentedAt))
    .limit(query.limit);
  return { items: rows.map((row) => ({ ...row, consentedAt: row.consentedAt.toISOString() })) };
}

export async function revokeConsent(user: AuthUserContext, consentId: string, reason: string) {
  requireSecurityRead(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [row] = await db.select({ id: consentRecords.id, status: consentRecords.status })
    .from(consentRecords)
    .where(and(eq(consentRecords.id, consentId), eq(consentRecords.orgId, user.orgId!)))
    .limit(1);
  if (!row) throw new AuthorizationError("Consent record not found", 404);
  if (row.status !== "revoked") {
    await db.update(consentRecords)
      .set({ status: "revoked" })
      .where(eq(consentRecords.id, consentId));
  }
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "consent_revoked",
    targetType: "consent",
    targetId: consentId,
    reason,
  });
  return { revoked: true };
}

export async function offboardAgent(user: AuthUserContext, body: {
  agentUserId: string;
  replacementUserId: string | null;
  deactivate: boolean;
  reason: string;
}) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  if (body.agentUserId === user.id) throw new AuthorizationError("Cannot offboard yourself", 400);
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.select({ id: users.id })
      .from(users)
      .where(and(eq(users.orgId, user.orgId!), eq(users.role, "owner_admin"), eq(users.isActive, true)))
      .for("update");
    const [target] = await tx.select({
      id: users.id,
      role: users.role,
      isActive: users.isActive,
    }).from(users).where(and(eq(users.id, body.agentUserId), eq(users.orgId, user.orgId!))).limit(1);
    if (!target) throw new AuthorizationError("Agent not found", 404);
    if (target.role !== "agent") throw new AuthorizationError("Target must be an agent", 400);

    if (body.replacementUserId) {
      const [replacement] = await tx.select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(and(
          eq(users.id, body.replacementUserId),
          eq(users.orgId, user.orgId!),
          eq(users.isActive, true),
        ))
        .limit(1);
      if (!replacement) throw new AuthorizationError("Replacement must be active", 400);
    }

    if (body.deactivate) {
      await tx.update(users).set({ isActive: false, updatedAt: new Date() })
        .where(eq(users.id, target.id));
    }
    await tx.delete(sessions).where(eq(sessions.userId, target.id));

    const replacementId = body.replacementUserId;
    const leadResult = replacementId
      ? await tx.update(leads).set({ ownerId: replacementId, updatedAt: new Date() })
          .where(and(eq(leads.orgId, user.orgId!), eq(leads.ownerId, target.id))).returning({ id: leads.id })
      : await tx.update(leads).set({ ownerId: null, updatedAt: new Date() })
          .where(and(eq(leads.orgId, user.orgId!), eq(leads.ownerId, target.id))).returning({ id: leads.id });
    const conversationResult = await tx.update(conversations)
      .set({ assignedToId: replacementId, updatedAt: new Date() })
      .where(and(eq(conversations.orgId, user.orgId!), eq(conversations.assignedToId, target.id)))
      .returning({ id: conversations.id });
    const taskResult = await tx.update(tasks)
      .set({ assignedToId: replacementId, updatedAt: new Date() })
      .where(and(eq(tasks.orgId, user.orgId!), eq(tasks.assignedToId, target.id), eq(tasks.status, "open")))
      .returning({ id: tasks.id });
    const holdResult = await tx.update(inventoryHolds)
      .set({ heldByUserId: replacementId })
      .where(and(eq(inventoryHolds.orgId, user.orgId!), eq(inventoryHolds.heldByUserId, target.id), isNull(inventoryHolds.releasedAt)))
      .returning({ id: inventoryHolds.id });
    const visitResult = await tx.update(siteVisits)
      .set({ assignedToId: replacementId, updatedAt: new Date() })
      .where(and(
        eq(siteVisits.orgId, user.orgId!),
        eq(siteVisits.assignedToId, target.id),
        eq(siteVisits.outcome, "scheduled"),
        gte(siteVisits.scheduledAt, new Date()),
      ))
      .returning({ id: siteVisits.id });

    await tx.insert(auditLogs).values([
      {
        orgId: user.orgId!,
        actorUserId: user.id,
        actorRole: user.role,
        action: "session_revoke",
        targetType: "user",
        targetId: target.id,
        reason: body.reason,
      },
      {
        orgId: user.orgId!,
        actorUserId: user.id,
        actorRole: user.role,
        action: "lead_assigned",
        targetType: "offboard_agent",
        targetId: target.id,
        reason: body.reason,
        metadata: {
          replacementUserId: replacementId,
          leads: leadResult.length,
          conversations: conversationResult.length,
          tasks: taskResult.length,
          holds: holdResult.length,
          visits: visitResult.length,
        },
      },
    ]);
    return {
      deactivated: body.deactivate,
      counts: {
        leads: leadResult.length,
        conversations: conversationResult.length,
        tasks: taskResult.length,
        holds: holdResult.length,
        visits: visitResult.length,
      },
    };
  });
}

export async function anonymiseLead(user: AuthUserContext, leadId: string, body: {
  reason: string;
  confirmation: string;
}) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  if (body.confirmation !== "ANONYMISE") {
    throw new AuthorizationError("Typed confirmation required", 400);
  }
  const db = getDb();
  return db.transaction(async (tx) => {
    const [lead] = await tx.select({ id: leads.id, contactId: leads.contactId })
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.orgId, user.orgId!)))
      .limit(1);
    if (!lead) throw new AuthorizationError("Lead not found", 404);

    await tx.update(contacts).set({
      fullName: "Anonymised Buyer",
      primaryPhoneE164: null,
      email: null,
      city: null,
      locality: null,
      isAnonymized: true,
      updatedAt: new Date(),
    }).where(and(eq(contacts.id, lead.contactId), eq(contacts.orgId, user.orgId!)));
    await tx.update(contactIdentities).set({
      phoneE164: null,
      waId: null,
      bsuid: null,
      igId: null,
      psid: null,
      metaLeadId: null,
      linkedinLeadId: null,
    }).where(and(eq(contactIdentities.contactId, lead.contactId), eq(contactIdentities.orgId, user.orgId!)));
    await tx.update(leads).set({
      fullName: "Anonymised Buyer",
      locality: null,
      status: "archived",
      lostReason: null,
      lostNote: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
      fbclid: null,
      gclid: null,
      referrer: null,
      tags: [],
      scoreReasons: [],
      updatedAt: new Date(),
    }).where(eq(leads.id, leadId));
    await tx.update(consentRecords).set({
      status: "revoked",
      noticeText: "Consent withdrawn - notice archived",
      ipAddress: null,
      ipHmac: null,
      userAgent: null,
    }).where(and(eq(consentRecords.leadId, leadId), eq(consentRecords.orgId, user.orgId!)));
    await tx.update(siteVisits).set({
      pickupPoint: null,
      vehicleNotes: null,
      updatedAt: new Date(),
    }).where(and(eq(siteVisits.leadId, leadId), eq(siteVisits.orgId, user.orgId!)));
    await tx.update(bookings).set({
      discountReason: null,
      cancelReason: null,
    }).where(and(eq(bookings.leadId, leadId), eq(bookings.orgId, user.orgId!)));
    await tx.update(automationRuns).set({
      inputs: {},
      decisions: {},
      outcome: "Personal details removed",
    }).where(and(eq(automationRuns.leadId, leadId), eq(automationRuns.orgId, user.orgId!)));
    await tx.update(dataRequests).set({
      subjectName: "Anonymised Subject",
      updatedAt: new Date(),
    }).where(and(eq(dataRequests.leadId, leadId), eq(dataRequests.orgId, user.orgId!)));
    await tx.update(inventoryHolds).set({ releasedAt: new Date(), releaseReason: "Anonymisation" })
      .where(and(eq(inventoryHolds.leadId, leadId), eq(inventoryHolds.orgId, user.orgId!), isNull(inventoryHolds.releasedAt)));
    await tx.update(tasks).set({ title: "Personal details removed", description: null })
      .where(and(eq(tasks.leadId, leadId), eq(tasks.orgId, user.orgId!)));
    await tx.update(leadEvents).set({ summary: "Personal details removed", metadata: {} })
      .where(and(eq(leadEvents.leadId, leadId), eq(leadEvents.orgId, user.orgId!)));
    await tx.update(messages).set({
      body: "[Personal content removed]",
      renderedVariables: {},
      mediaUrl: null,
      errorMessage: null,
      metadata: {},
    }).where(and(eq(messages.orgId, user.orgId!), sql`EXISTS (SELECT 1 FROM "conversations" c WHERE c.id = ${messages.conversationId} AND c.lead_id = ${leadId})`));
    await tx.update(conversations).set({ lastMessagePreview: null })
      .where(and(eq(conversations.leadId, leadId), eq(conversations.orgId, user.orgId!)));
    await tx.update(visitFeedback).set({ notes: null })
      .where(and(eq(visitFeedback.leadId, leadId), eq(visitFeedback.orgId, user.orgId!)));
    await tx.update(capiEvents).set({ payload: {}, eventId: null })
      .where(and(eq(capiEvents.leadId, leadId), eq(capiEvents.orgId, user.orgId!)));
    await tx.update(integrationEvents).set({ payload: {}, error: null })
      .where(eq(integrationEvents.orgId, user.orgId!));
    await tx.update(documents).set({ title: "Anonymised document", metadataJson: {} })
      .where(and(eq(documents.leadId, leadId), eq(documents.orgId, user.orgId!)));
    await tx.update(eventRegistrations).set({ attendeeName: "Anonymised Attendee", phoneE164: "0000000000" })
      .where(and(eq(eventRegistrations.leadId, leadId), eq(eventRegistrations.orgId, user.orgId!)));
    await tx.update(savedViews).set({ filtersJson: {}, name: "Anonymised View" })
      .where(eq(savedViews.orgId, user.orgId!));
    await tx.update(notifications).set({ title: "Notification", body: "Personal content removed", linkUrl: null })
      .where(eq(notifications.orgId, user.orgId!));
    await tx.insert(auditLogs).values([
      {
        orgId: user.orgId!,
        actorUserId: user.id,
        actorRole: user.role,
        action: "deletion_requested",
        targetType: "lead",
        targetId: leadId,
        reason: body.reason,
      },
      {
        orgId: user.orgId!,
        actorUserId: user.id,
        actorRole: user.role,
        action: "deletion_executed",
        targetType: "lead",
        targetId: leadId,
        reason: body.reason,
      },
    ]);
    return { anonymised: true, leadId };
  });
}

export async function getSecurityOverview(user: AuthUserContext) {
  requireSecurityRead(user);
  if (!user.orgId) return { roleMatrix: {}, policy: null, backup: null, appendOnlyAudit: true };
  const db = getDb();
  const policyRows = await db.select({ key: settings.key, value: settings.value })
    .from(settings).where(eq(settings.orgId, user.orgId!));
  const map = new Map(policyRows.map((row) => [row.key, row.value]));
  const policy = {
    maskContactsForAgents: Boolean((map.get("mask_contacts_for_agents") as { enabled?: boolean } | undefined)?.enabled ?? true),
    dailyRevealLimit: Number((map.get("daily_reveal_limit") as { limit?: number } | undefined)?.limit ?? 25),
    exportRowCap: Number((map.get("export_row_cap") as { limit?: number } | undefined)?.limit ?? 5000),
    requireExportReason: Boolean((map.get("require_export_reason") as { enabled?: boolean } | undefined)?.enabled ?? true),
    sessionIdleTimeoutMinutes: Number((map.get("session_idle_timeout_minutes") as { minutes?: number } | undefined)?.minutes ?? 480),
  };
  return {
    roleMatrix: {
      owner_admin: { security: "full", sessions: "full", policy: "full" },
      manager: { security: "read_only", sessions: "none", policy: "none" },
      agent: { security: "none", sessions: "none", policy: "none" },
      marketing: { security: "none", sessions: "none", policy: "none" },
    },
    policy,
    backup: { status: "Demo", lastSeedOrMigration: "CLI-managed demo state", disclaimer: "Production design commitment, not a certification" },
    appendOnlyAudit: true,
  };
}

export async function patchSecurityPolicy(user: AuthUserContext, patch: {
  maskContactsForAgents?: boolean;
  dailyRevealLimit?: number;
  exportRowCap?: number;
  requireExportReason?: boolean;
  sessionIdleTimeoutMinutes?: number;
  confirmation?: string;
}) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const weakening =
    patch.maskContactsForAgents === false ||
    (patch.dailyRevealLimit !== undefined && patch.dailyRevealLimit > 25) ||
    (patch.exportRowCap !== undefined && patch.exportRowCap > 5000) ||
    patch.requireExportReason === false ||
    (patch.sessionIdleTimeoutMinutes !== undefined && patch.sessionIdleTimeoutMinutes > 480);
  if (weakening && patch.confirmation !== "WEAKEN SECURITY") {
    throw new AuthorizationError("Typed weakening confirmation required", 400);
  }
  const db = getDb();
  const mapping: Array<[keyof typeof patch, string]> = [
    ["maskContactsForAgents", "mask_contacts_for_agents"],
    ["dailyRevealLimit", "daily_reveal_limit"],
    ["exportRowCap", "export_row_cap"],
    ["requireExportReason", "require_export_reason"],
    ["sessionIdleTimeoutMinutes", "session_idle_timeout_minutes"],
  ];
  await db.transaction(async (tx) => {
    for (const [field, key] of mapping) {
      if (patch[field] === undefined) continue;
      const value = field === "dailyRevealLimit" || field === "exportRowCap"
        ? { limit: patch[field] }
        : field === "sessionIdleTimeoutMinutes"
          ? { minutes: patch[field] }
          : { enabled: patch[field] };
      const [oldRow] = await tx.select({ value: settings.value })
        .from(settings).where(and(eq(settings.orgId, user.orgId!), eq(settings.key, key))).limit(1);
      await tx.insert(settings).values({
        orgId: user.orgId!,
        key,
        value,
        updatedById: user.id,
      }).onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value, updatedById: user.id, updatedAt: new Date() },
      });
      await tx.insert(auditLogs).values({
        orgId: user.orgId!,
        actorUserId: user.id,
        actorRole: user.role,
        action: "setting_change",
        targetType: "security_policy",
        targetId: key,
        reason: "Security policy updated",
        metadata: { oldValue: oldRow?.value ?? null, newValue: value },
      });
    }
  });
  return getSecurityOverview(user);
}

export async function getLeadAccessLog(user: AuthUserContext, leadId: string) {
  requireSecurityRead(user);
  if (!user.orgId) return { items: [] };
  const db = getDb();
  const [lead] = await db.select({ id: leads.id }).from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, user.orgId!))).limit(1);
  if (!lead) throw new AuthorizationError("Lead not found", 404);
  const rows = await db.select({
    id: auditLogs.id,
    action: auditLogs.action,
    actorRole: auditLogs.actorRole,
    targetId: auditLogs.targetId,
    reason: auditLogs.reason,
    createdAt: auditLogs.createdAt,
  }).from(auditLogs).where(and(
    eq(auditLogs.orgId, user.orgId!),
    eq(auditLogs.targetType, "lead"),
    eq(auditLogs.targetId, leadId),
    or(
      eq(auditLogs.action, "lead_viewed"),
      eq(auditLogs.action, "reveal"),
      eq(auditLogs.action, "export"),
      eq(auditLogs.action, "stage_change"),
      eq(auditLogs.action, "assignment"),
      eq(auditLogs.action, "booking_created"),
    ),
  )).orderBy(desc(auditLogs.createdAt)).limit(100);
  return { items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })) };
}

export async function listSecurityAlerts(user: AuthUserContext) {
  requireSecurityRead(user);
  if (!user.orgId) return { items: [] };
  const db = getDb();
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const revealRows = await db.select({
    actorUserId: auditLogs.actorUserId,
    count: sql<number>`count(*)::int`,
  }).from(auditLogs).where(and(
    eq(auditLogs.orgId, user.orgId!),
    eq(auditLogs.action, "reveal"),
    gte(auditLogs.createdAt, oneHourAgo),
  )).groupBy(auditLogs.actorUserId);
  const items = revealRows
    .filter((row) => Number(row.count) > 10)
    .map((row) => ({
      id: `reveals-${row.actorUserId ?? "unknown"}`,
      severity: "high",
      type: "excessive_reveals",
      acknowledged: false,
      message: "More than 10 contact reveals in one hour",
    }));
  const [newIp] = await db.select({ id: auditLogs.id }).from(auditLogs)
    .where(and(eq(auditLogs.orgId, user.orgId!), eq(auditLogs.action, "login"), ne(auditLogs.actorRole, "owner_admin")))
    .limit(1);
  if (newIp) items.push({
    id: "owner-login-review",
    severity: "medium",
    type: "login_review",
    acknowledged: false,
    message: "Owner login review required",
  });
  return { items };
}

export async function createDataRequest(user: AuthUserContext, body: {
  requestType: "deletion" | "access";
  leadId?: string;
  contactId?: string;
  subjectName: string;
  subjectReference: string;
  reason: string;
  dueAt: string;
}) {
  requireSecurityRead(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [row] = await db.insert(dataRequests).values({
    orgId: user.orgId!,
    leadId: body.leadId ?? null,
    contactId: body.contactId ?? null,
    requestType: body.requestType,
    status: "requested",
    subjectName: body.subjectName,
    subjectReference: body.subjectReference,
    reason: body.reason,
    dueAt: new Date(body.dueAt),
    createdById: user.id,
  }).returning();
  if (!row) throw new Error("Failed to create data request");
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "deletion_requested",
    targetType: "data_request",
    targetId: row.id,
    reason: body.reason,
  });
  return row;
}

export async function listDataRequests(user: AuthUserContext) {
  requireSecurityRead(user);
  if (!user.orgId) return { items: [] };
  const db = getDb();
  const rows = await db.select().from(dataRequests)
    .where(eq(dataRequests.orgId, user.orgId!))
    .orderBy(desc(dataRequests.createdAt)).limit(100);
  return {
    items: rows.map((row) => ({
      ...row,
      dueAt: row.dueAt.toISOString(),
      approvedAt: row.approvedAt?.toISOString() ?? null,
      executedAt: row.executedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
  };
}

export async function approveDataRequest(user: AuthUserContext, requestId: string, reason: string) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [row] = await db.update(dataRequests).set({
    status: "approved",
    approvedById: user.id,
    approvedAt: new Date(),
    updatedAt: new Date(),
  }).where(and(eq(dataRequests.id, requestId), eq(dataRequests.orgId, user.orgId!))).returning();
  if (!row) throw new AuthorizationError("Data request not found", 404);
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "data_request_approved",
    targetType: "data_request",
    targetId: requestId,
    reason,
  });
  return row;
}

export async function executeDataRequest(user: AuthUserContext, requestId: string, reason: string) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [request] = await db.select().from(dataRequests)
    .where(and(eq(dataRequests.id, requestId), eq(dataRequests.orgId, user.orgId!))).limit(1);
  if (!request) throw new AuthorizationError("Data request not found", 404);
  if (request.status !== "approved") throw new AuthorizationError("Request must be approved first", 400);
  if (request.requestType === "deletion" && request.leadId) {
    await anonymiseLead(user, request.leadId, { reason, confirmation: "ANONYMISE" });
  }
  const [row] = await db.update(dataRequests).set({
    status: "executed",
    executedById: user.id,
    executedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(dataRequests.id, requestId)).returning();
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "deletion_executed",
    targetType: "data_request",
    targetId: requestId,
    reason,
  });
  return row;
}

export async function exportDataRequest(user: AuthUserContext, requestId: string) {
  requireSecurityRead(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [request] = await db.select().from(dataRequests)
    .where(and(eq(dataRequests.id, requestId), eq(dataRequests.orgId, user.orgId!))).limit(1);
  if (!request) throw new AuthorizationError("Data request not found", 404);
  if (request.requestType !== "access") throw new AuthorizationError("Data export is only available for access requests", 400);

  const payload: Record<string, unknown> = {
    request: {
      id: request.id,
      requestType: request.requestType,
      status: request.status,
      dueAt: request.dueAt.toISOString(),
    },
  };
  if (request.leadId) {
    const [lead] = await db.select().from(leads)
      .where(and(eq(leads.id, request.leadId), eq(leads.orgId, user.orgId!))).limit(1);
    payload.lead = lead ?? null;
  }
  if (request.contactId) {
    const [contact] = await db.select().from(contacts)
      .where(and(eq(contacts.id, request.contactId), eq(contacts.orgId, user.orgId!))).limit(1);
    payload.contact = contact ?? null;
  }
  await recordAuditLog({
    orgId: user.orgId!,
    actorUserId: user.id,
    actorRole: user.role,
    action: "export",
    targetType: "data_request",
    targetId: requestId,
    reason: "Data-subject export",
  });
  return payload;
}
