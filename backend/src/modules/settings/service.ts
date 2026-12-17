import { createHash } from "node:crypto";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  auditLogs,
  conversations,
  inventoryHolds,
  leads,
  messageTemplates,
  messages,
  organizations,
  sessions,
  settings,
  siteVisits,
  tasks,
  users,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";

function requireOwner(user: AuthUserContext) {
  if (user.role !== "owner_admin") throw new AuthorizationError("Insufficient permissions", 403);
}

function requireOwnerOrManager(user: AuthUserContext) {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError("Insufficient permissions", 403);
  }
}

async function assertSectionVersion(orgId: string, sectionVersion: string) {
  const db = getDb();
  const [org] = await db.select({ updatedAt: organizations.updatedAt })
    .from(organizations).where(eq(organizations.id, orgId)).limit(1);
  if (!org) throw new AuthorizationError("Organization not found", 404);
  if (org.updatedAt.toISOString() !== sectionVersion) {
    throw new AuthorizationError("Settings changed by another user", 409);
  }
}

async function bumpOrganizationVersion(orgId: string) {
  const db = getDb();
  await db.update(organizations).set({ updatedAt: new Date() }).where(eq(organizations.id, orgId));
}

export async function getSettingsOverview(user: AuthUserContext) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const [org] = await db.select({
    id: organizations.id,
    name: organizations.name,
    brandColor: organizations.brandColor,
    updatedAt: organizations.updatedAt,
  }).from(organizations).where(eq(organizations.id, user.orgId)).limit(1);
  if (!org) throw new AuthorizationError("Organization not found", 404);

  const [teamRows, settingRows] = await Promise.all([
    db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      teamId: users.teamId,
      preferredUnit: users.preferredUnit,
    }).from(users).where(eq(users.orgId, user.orgId)),
    db.select({ key: settings.key, value: settings.value, updatedAt: settings.updatedAt })
      .from(settings).where(eq(settings.orgId, user.orgId)),
  ]);
  const map = new Map(settingRows.map((row) => [row.key, row]));
  const objectValue = (key: string, fallback: Record<string, unknown>) => {
    const found = map.get(key)?.value;
    return found && typeof found === "object" ? found as Record<string, unknown> : fallback;
  };
  const notice = objectValue("public_consent_notice", { version: 1, noticeText: "" });
  return {
    sectionVersion: org.updatedAt.toISOString(),
    teamRoles: {
      users: teamRows,
      lastChangedAt: org.updatedAt.toISOString(),
    },
    pipeline: {
      stages: ["new", "contacted", "qualified", "visit_scheduled", "visited", "negotiation", "booked", "lost"],
      sources: ["meta", "linkedin", "google", "offline", "event", "landing_page", "whatsapp", "referral", "import"],
      lostReasons: ["price", "location", "timeline", "competitor", "unreachable", "not_interested", "duplicate", "other"],
      readOnly: true,
    },
    assignmentSla: {
      strategy: (objectValue("assignment_strategy", { strategy: "round_robin" }).strategy ?? "round_robin"),
      slaMinutes: Number((objectValue("sla_untouched_minutes", { minutes: 15 }).minutes ?? 15)),
      workingHours: objectValue("working_hours_ist", { start: "09:30", end: "19:00", days: [1, 2, 3, 4, 5, 6], timeZone: "Asia/Kolkata" }),
      timeZone: "Asia/Kolkata",
    },
    templates: await listTemplates(user.orgId),
    inventoryBooking: {
      bookingNumberPrefix: objectValue("booking_number_prefix", { prefix: "RIR" }).prefix ?? "RIR",
      managerDiscountCapBps: objectValue("max_discount_bps_manager", { bps: 200 }).bps ?? 200,
      defaultHoldHours: objectValue("default_hold_hours", { hours: 48 }).hours ?? 48,
      maxHoldHours: objectValue("max_hold_hours", { hours: 168 }).hours ?? 168,
      maxAgentHolds: objectValue("max_agent_holds", { limit: 3 }).limit ?? 3,
      paymentScheduleTemplates: objectValue("payment_schedule_templates", { templates: [] }).templates ?? [],
      defaultAreaUnit: objectValue("default_area_unit", { unit: "sqft" }).unit ?? "sqft",
      readOnly: true,
    },
    publicBranding: {
      companyName: org.name,
      brandColor: org.brandColor,
      publicWhatsappNumber: objectValue("public_whatsapp_number", { number: "+918040009000" }).number ?? "+918040009000",
      consentNoticeVersion: Number(notice.version ?? 1),
      consentNoticeHash: typeof notice.hash === "string" ? notice.hash : null,
    },
  };
}

async function listTemplates(orgId: string) {
  const db = getDb();
  return db.select({
    id: messageTemplates.id,
    name: messageTemplates.name,
    category: messageTemplates.category,
    language: messageTemplates.language,
    body: messageTemplates.body,
    variables: messageTemplates.variables,
    isReraRequired: messageTemplates.isReraRequired,
    needsNativeReview: messageTemplates.needsNativeReview,
    providerTemplateName: messageTemplates.providerTemplateName,
    version: messageTemplates.version,
    isActive: messageTemplates.isActive,
  }).from(messageTemplates).where(and(eq(messageTemplates.orgId, orgId), eq(messageTemplates.isActive, true)));
}

export async function patchTeamRole(user: AuthUserContext, targetUserId: string, body: {
  sectionVersion: string;
  reason?: string;
  confirmation?: string;
  role?: "owner_admin" | "manager" | "agent" | "marketing";
  isActive?: boolean;
}) {
  requireOwner(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  await assertSectionVersion(user.orgId, body.sectionVersion);
  const db = getDb();

  return db.transaction(async (tx) => {
    const ownerRows = await tx.select({ id: users.id })
      .from(users).where(and(eq(users.orgId, user.orgId!), eq(users.role, "owner_admin"), eq(users.isActive, true))).for("update");
    const [target] = await tx.select({
      id: users.id,
      role: users.role,
      isActive: users.isActive,
      name: users.name,
    }).from(users).where(and(eq(users.id, targetUserId), eq(users.orgId, user.orgId!))).limit(1).for("update");
    if (!target) throw new AuthorizationError("User not found", 404);
    if (target.id === user.id) {
      if (body.role && body.role !== "owner_admin") throw new AuthorizationError("Cannot change or demote your own role", 400);
      if (body.isActive === false) throw new AuthorizationError("Cannot deactivate yourself", 400);
    }

    const nextRole = body.role ?? target.role;
    const nextActive = body.isActive ?? target.isActive;
    if (target.role === "owner_admin" && (nextRole !== "owner_admin" || nextActive === false)) {
      if (ownerRows.length <= 1) {
        throw new AuthorizationError("Cannot remove the last active Owner", 400);
      }
    }
    if (nextRole === "owner_admin" && target.role !== "owner_admin") {
      if (!body.reason || body.confirmation !== "PROMOTE OWNER") {
        throw new AuthorizationError("Promotion to Owner requires a reason and typed confirmation", 400);
      }
    }

    if (nextActive === false || (target.role === "agent" && nextRole === "marketing")) {
      const [leadCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(leads).where(and(eq(leads.orgId, user.orgId!), eq(leads.ownerId, target.id), eq(leads.status, "active")));
      const [taskCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(tasks).where(and(eq(tasks.orgId, user.orgId!), eq(tasks.assignedToId, target.id), eq(tasks.status, "open")));
      const [conversationCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(conversations).where(and(eq(conversations.orgId, user.orgId!), eq(conversations.assignedToId, target.id), eq(conversations.status, "open")));
      const [holdCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(inventoryHolds).where(and(eq(inventoryHolds.orgId, user.orgId!), eq(inventoryHolds.heldByUserId, target.id), isNull(inventoryHolds.releasedAt)));
      const [visitCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(siteVisits).where(and(eq(siteVisits.orgId, user.orgId!), eq(siteVisits.assignedToId, target.id), eq(siteVisits.outcome, "scheduled"), gte(siteVisits.scheduledAt, new Date())));
      const counts = {
        leads: Number(leadCount?.count ?? 0),
        tasks: Number(taskCount?.count ?? 0),
        conversations: Number(conversationCount?.count ?? 0),
        holds: Number(holdCount?.count ?? 0),
        futureVisits: Number(visitCount?.count ?? 0),
      };
      const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
      if (total > 0) {
        throw new AuthorizationError(
          `Cannot deactivate or change role while open resources remain (${JSON.stringify(counts)}). Use M9a offboarding flow POST /api/security/offboard-agent`,
          409,
        );
      }
    }

    await tx.update(users).set({
      role: nextRole,
      isActive: nextActive,
      updatedAt: new Date(),
    }).where(eq(users.id, target.id));
    await tx.update(organizations).set({ updatedAt: new Date() }).where(eq(organizations.id, user.orgId!));
    await tx.delete(sessions).where(and(eq(sessions.userId, target.id), eq(sessions.orgId, user.orgId!)));

    await tx.insert(auditLogs).values({
      orgId: user.orgId!,
      actorUserId: user.id,
      actorRole: user.role,
      action: "role_change",
      targetType: "user",
      targetId: target.id,
      reason: body.reason ?? "Team role state changed",
      metadata: { oldRole: target.role, newRole: nextRole, oldIsActive: target.isActive, newIsActive: nextActive },
    });
    return { id: target.id, role: nextRole, isActive: nextActive };
  });
}

export async function patchAssignmentSla(user: AuthUserContext, body: {
  sectionVersion: string;
  reason: string;
  strategy: "round_robin" | "by_project" | "by_language" | "least_loaded" | "by_project_and_language";
  slaMinutes: number;
  workingHours: { start: string; end: string; days: number[] };
}) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  await assertSectionVersion(user.orgId, body.sectionVersion);
  if (body.workingHours.start >= body.workingHours.end) {
    throw new AuthorizationError("Working-hours end must be after start", 400);
  }
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.insert(settings).values([
      { orgId: user.orgId!, key: "assignment_strategy", value: { strategy: body.strategy }, updatedById: user.id },
      { orgId: user.orgId!, key: "sla_untouched_minutes", value: { minutes: body.slaMinutes }, updatedById: user.id },
      { orgId: user.orgId!, key: "working_hours_ist", value: { ...body.workingHours, timeZone: "Asia/Kolkata" }, updatedById: user.id },
    ]).onConflictDoUpdate({
      target: [settings.orgId, settings.key],
      set: { value: sql`excluded.value`, updatedById: user.id, updatedAt: new Date() },
    });
    await tx.update(organizations).set({ updatedAt: new Date() }).where(eq(organizations.id, user.orgId!));
    await tx.insert(auditLogs).values({
      orgId: user.orgId!,
      actorUserId: user.id,
      actorRole: user.role,
      action: "setting_change",
      targetType: "settings",
      targetId: "assignment_sla",
      reason: body.reason,
      metadata: { strategy: body.strategy, slaMinutes: body.slaMinutes, workingHours: body.workingHours },
    });
  });
  return getSettingsOverview(user);
}

export async function previewAssignment(user: AuthUserContext, body: {
  preferredLanguage: "en" | "kn" | "hi";
  projectId: string | null;
  strategy: "round_robin" | "by_project" | "by_language" | "least_loaded" | "by_project_and_language";
}) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  const db = getDb();
  const candidates = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
  }).from(users).where(and(
    eq(users.orgId, user.orgId),
    eq(users.role, "agent"),
    eq(users.isActive, true),
  ));
  if (candidates.length === 0) return { advisorId: null, advisorName: null, reason: "No active agents" };
  if (body.strategy === "least_loaded") {
    const withLoads = await Promise.all(candidates.map(async (candidate) => {
      const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(leads)
        .where(and(eq(leads.orgId, user.orgId!), eq(leads.ownerId, candidate.id), eq(leads.status, "active")));
      return { candidate, load: Number(row?.count ?? 0) };
    }));
    withLoads.sort((a, b) => a.load - b.load);
    const first = withLoads[0];
    return first ? { advisorId: first.candidate.id, advisorName: first.candidate.name, reason: "Lowest active lead load" } : { advisorId: null, advisorName: null, reason: "No candidate" };
  }
  const index = body.projectId ? candidates.findIndex((candidate) => candidate.id) : 0;
  const candidate = candidates[Math.max(0, index) % candidates.length]!;
  return { advisorId: candidate.id, advisorName: candidate.name, reason: `Preview for ${body.strategy}` };
}

export async function patchPublicBranding(user: AuthUserContext, body: {
  sectionVersion: string;
  reason: string;
  companyName?: string;
  brandColor?: "#292722" | "#1F2937" | "#172554" | "#3F2A20" | "#334155";
  publicWhatsappNumber?: string;
  consentNoticeText?: string;
}) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  await assertSectionVersion(user.orgId, body.sectionVersion);
  const db = getDb();

  await db.transaction(async (tx) => {
    const [org] = await tx.select({
      name: organizations.name,
      brandColor: organizations.brandColor,
    }).from(organizations).where(eq(organizations.id, user.orgId!)).limit(1);
    if (!org) throw new AuthorizationError("Organization not found", 404);

    const oldWhatsapp = await tx.select({ value: settings.value }).from(settings)
      .where(and(eq(settings.orgId, user.orgId!), eq(settings.key, "public_whatsapp_number"))).limit(1);
    const oldNotice = await tx.select({ value: settings.value }).from(settings)
      .where(and(eq(settings.orgId, user.orgId!), eq(settings.key, "public_consent_notice"))).limit(1);

    if (body.companyName !== undefined || body.brandColor !== undefined) {
      await tx.update(organizations).set({
        name: body.companyName ?? org.name,
        brandColor: body.brandColor ?? org.brandColor,
        updatedAt: new Date(),
      }).where(eq(organizations.id, user.orgId!));
    }
    if (body.publicWhatsappNumber !== undefined) {
      await tx.insert(settings).values({
        orgId: user.orgId!,
        key: "public_whatsapp_number",
        value: { number: body.publicWhatsappNumber },
        updatedById: user.id,
      }).onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value: { number: body.publicWhatsappNumber }, updatedById: user.id, updatedAt: new Date() },
      });
    }
    if (body.consentNoticeText !== undefined) {
      const oldObj = oldNotice[0]?.value as { version?: number } | undefined;
      const nextVersion = Number(oldObj?.version ?? 0) + 1;
      const hash = createHash("sha256").update(body.consentNoticeText).digest("hex");
      await tx.insert(settings).values({
        orgId: user.orgId!,
        key: "public_consent_notice",
        value: { version: nextVersion, hash },
        updatedById: user.id,
      }).onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value: { version: nextVersion, hash }, updatedById: user.id, updatedAt: new Date() },
      });
    }

    await tx.update(organizations).set({ updatedAt: new Date() }).where(eq(organizations.id, user.orgId!));
    await tx.insert(auditLogs).values({
      orgId: user.orgId!,
      actorUserId: user.id,
      actorRole: user.role,
      action: "setting_change",
      targetType: "public_branding",
      targetId: user.orgId!,
      reason: body.reason,
      metadata: {
        oldCompanyName: org.name,
        newCompanyName: body.companyName ?? org.name,
        oldBrandColor: org.brandColor,
        newBrandColor: body.brandColor ?? org.brandColor,
        oldWhatsapp: (oldWhatsapp[0]?.value as { number?: string } | undefined)?.number ?? null,
        newWhatsapp: body.publicWhatsappNumber ?? null,
        consentNoticeVersion: body.consentNoticeText !== undefined
          ? Number((oldNotice[0]?.value as { version?: number } | undefined)?.version ?? 0) + 1
          : undefined,
        consentNoticeHash: body.consentNoticeText !== undefined
          ? createHash("sha256").update(body.consentNoticeText).digest("hex")
          : undefined,
      },
    });
  });
  return getSettingsOverview(user);
}

export async function createTemplateSetting(user: AuthUserContext, body: {
  sectionVersion: string;
  reason: string;
  name: string;
  category: "marketing" | "utility" | "authentication";
  language: "en" | "kn" | "hi";
  body: string;
  variables: string[];
  isReraRequired: boolean;
  needsNativeReview: boolean;
  providerTemplateName?: string | null;
}) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  await assertSectionVersion(user.orgId, body.sectionVersion);
  const db = getDb();
  const [created] = await db.insert(messageTemplates).values({
    orgId: user.orgId,
    name: body.name,
    category: body.category,
    language: body.language,
    body: body.body,
    variables: body.variables,
    isReraRequired: body.isReraRequired,
    needsNativeReview: body.needsNativeReview,
    providerTemplateName: body.providerTemplateName ?? null,
    version: 1,
    isActive: true,
  }).returning();
  if (!created) throw new Error("Failed to create template");
  await bumpOrganizationVersion(user.orgId);
  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "setting_change",
    targetType: "message_template",
    targetId: created.id,
    reason: body.reason,
    metadata: { operation: "create", name: body.name, category: body.category, language: body.language, version: 1 },
  });
  return created;
}

export async function patchTemplateSetting(user: AuthUserContext, templateId: string, body: {
  sectionVersion: string;
  reason: string;
  name?: string;
  category?: "marketing" | "utility" | "authentication";
  language?: "en" | "kn" | "hi";
  body?: string;
  variables?: string[];
  isReraRequired?: boolean;
  needsNativeReview?: boolean;
  providerTemplateName?: string | null;
}) {
  requireOwnerOrManager(user);
  if (!user.orgId) throw new AuthorizationError("Organization required", 403);
  await assertSectionVersion(user.orgId, body.sectionVersion);
  if (body.category && user.role !== "owner_admin") {
    throw new AuthorizationError("Changing template category is Owner-only", 403);
  }
  const db = getDb();
  const [existing] = await db.select().from(messageTemplates)
    .where(and(eq(messageTemplates.id, templateId), eq(messageTemplates.orgId, user.orgId)))
    .limit(1);
  if (!existing) throw new AuthorizationError("Template not found", 404);

  const [sent] = await db.select({ id: messages.id }).from(messages)
    .where(and(eq(messages.templateId, templateId), eq(messages.orgId, user.orgId)))
    .limit(1);

  const patch = {
    name: body.name ?? existing.name,
    category: body.category ?? existing.category,
    language: body.language ?? existing.language,
    body: body.body ?? existing.body,
    variables: body.variables ?? existing.variables,
    isReraRequired: body.isReraRequired ?? existing.isReraRequired,
    needsNativeReview: body.needsNativeReview ?? existing.needsNativeReview,
    providerTemplateName: body.providerTemplateName !== undefined
      ? body.providerTemplateName
      : existing.providerTemplateName,
  };

  let result;
  if (sent) {
    await db.update(messageTemplates).set({ isActive: false, updatedAt: new Date() })
      .where(eq(messageTemplates.id, templateId));
    [result] = await db.insert(messageTemplates).values({
      orgId: user.orgId,
      ...patch,
      version: existing.version + 1,
      isActive: true,
      supersedesTemplateId: templateId,
    }).returning();
  } else {
    [result] = await db.update(messageTemplates).set({
      ...patch,
      updatedAt: new Date(),
    }).where(eq(messageTemplates.id, templateId)).returning();
  }
  if (!result) throw new Error("Failed to update template");
  await bumpOrganizationVersion(user.orgId);
  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "setting_change",
    targetType: "message_template",
    targetId: sent ? result.id : templateId,
    reason: body.reason,
    metadata: sent
      ? { operation: "new_version", supersedesTemplateId: templateId, version: result.version }
      : { operation: "update", oldVersion: existing.version, newVersion: existing.version },
  });
  return result;
}
