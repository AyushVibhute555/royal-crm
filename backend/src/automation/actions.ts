import { and, desc, eq, ilike, inArray } from "drizzle-orm";
import { getEnv } from "../config/env.js";
import type { getDb } from "../db/client.js";
import {
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  leadEvents,
  leads,
  messages,
  messageTemplates,
  notifications,
  projects,
  scheduledJobs,
  tasks,
  users,
} from "../db/schema/index.js";
import { getInboxChannelAdapter } from "../integrations/inbox/index.js";
import { isRecipientAllowlisted } from "../integrations/whatsapp/index.js";
import {
  applyTemplateReraFooter,
  evaluateConsentForMessage,
  renderTemplateBody,
} from "../modules/inbox/rules.js";
import { ensureLeadConversationRepo } from "../modules/inbox/repository.js";
import { releaseExpiredHolds } from "../modules/inventory/holds.service.js";
import { selectAdvisorForLeadTx } from "./assignment.js";
import { computeScaledDelayMs } from "./time-scale.js";
import type { AutomationAction } from "./types.js";

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export interface ActionStepLog {
  action: AutomationAction;
  status: "executed" | "skipped" | "failed" | "planned" | "queued";
  detail: string;
}

async function resolveLeadTemplateByKey(
  tx: DbTx,
  orgId: string,
  templateKey: string,
  preferredLanguage: string,
) {
  const lang = preferredLanguage === "kn" ? "kn" : "en";
  const searchPattern =
    templateKey === "welcome_by_language"
      ? "%welcome%"
      : templateKey === "visit_reminder"
        ? "%visit reminder%"
        : templateKey === "followup_1"
          ? "%follow-up 1%"
          : `%${templateKey}%`;

  let [tpl] = await tx
    .select()
    .from(messageTemplates)
    .where(
      and(
        eq(messageTemplates.orgId, orgId),
        eq(messageTemplates.language, lang),
        ilike(messageTemplates.name, searchPattern),
      ),
    )
    .limit(1);

  if (!tpl && lang !== "en") {
    [tpl] = await tx
      .select()
      .from(messageTemplates)
      .where(
        and(
          eq(messageTemplates.orgId, orgId),
          eq(messageTemplates.language, "en"),
          ilike(messageTemplates.name, searchPattern),
        ),
      )
      .limit(1);
  }
  return tpl ?? null;
}

export async function dispatchAutomatedTemplateStep(params: {
  tx: DbTx;
  orgId: string;
  ruleId: string;
  leadId: string;
  templateKey: string;
  now: Date;
}): Promise<{ status: "executed" | "skipped" | "failed"; detail: string }> {
  const { tx, orgId, ruleId, leadId, templateKey, now } = params;

  const [leadRow] = await tx
    .select({
      lead: leads,
      contact: contacts,
      project: projects,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .leftJoin(projects, eq(leads.projectId, projects.id))
    .where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)))
    .limit(1);

  if (!leadRow) {
    return { status: "skipped", detail: "Lead not found" };
  }

  const tpl = await resolveLeadTemplateByKey(
    tx,
    orgId,
    templateKey,
    leadRow.lead.preferredLanguage,
  );
  if (!tpl) {
    return {
      status: "skipped",
      detail: `Template "${templateKey}" not found`,
    };
  }

  const consents = await tx
    .select({ purpose: consentRecords.purpose, status: consentRecords.status })
    .from(consentRecords)
    .where(eq(consentRecords.contactId, leadRow.contact.id))
    .orderBy(desc(consentRecords.consentedAt));

  const consentGate = evaluateConsentForMessage({
    messageKind: "template",
    templateCategory: tpl.category,
    consents,
  });
  if (!consentGate.allowed) {
    return {
      status: "skipped",
      detail: consentGate.reason ?? "Consent blocked template dispatch",
    };
  }

  const rendered = renderTemplateBody({
    templateBody: tpl.body,
    requiredVariables: tpl.variables,
    variables: {
      lead_name: leadRow.lead.fullName,
      project_name: leadRow.project?.name ?? "Royal Infra Realty",
    },
  });

  const projectContext = leadRow.project
    ? {
        reraStatus: leadRow.project.reraStatus,
        reraNumber: leadRow.project.reraNumber,
        reraDeclaration: leadRow.project.reraDeclaration,
      }
    : null;

  let withRera: { body: string; reraFooterText: string | null };
  try {
    withRera = applyTemplateReraFooter({
      body: rendered.body,
      category: tpl.category,
      isReraRequired: tpl.isReraRequired,
      project: projectContext,
    });
  } catch (err) {
    return {
      status: "failed",
      detail: err instanceof Error ? err.message : "RERA guard blocked template",
    };
  }

  const adapter = getInboxChannelAdapter("whatsapp");
  if (adapter.mode() === "live" && leadRow.contact.isDemoSeed) {
    return {
      status: "skipped",
      detail: "Blocked live WhatsApp dispatch for synthetic seed contact (is_demo_seed=true)",
    };
  }

  const convId = await ensureLeadConversationRepo(orgId, leadId);
  if (!convId) {
    return { status: "skipped", detail: "Could not initialize conversation" };
  }

  const [identity] = await tx
    .select({ waId: contactIdentities.waId, bsuid: contactIdentities.bsuid })
    .from(contactIdentities)
    .where(
      and(
        eq(contactIdentities.orgId, orgId),
        eq(contactIdentities.contactId, leadRow.contact.id),
      ),
    )
    .limit(1);

  if (
    adapter.mode() === "live" &&
    !isRecipientAllowlisted({
      phoneE164: leadRow.contact.primaryPhoneE164,
      waId: identity?.waId ?? null,
      bsuid: identity?.bsuid ?? null,
    })
  ) {
    return {
      status: "skipped",
      detail: "Skipped live dispatch: recipient not in WHATSAPP_ALLOWLIST",
    };
  }

  const clientMessageId = `auto:${ruleId}:${leadId}:${tpl.id}`;
  const [dupMsg] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, convId),
        eq(messages.clientMessageId, clientMessageId),
      ),
    )
    .limit(1);

  if (dupMsg) {
    return { status: "skipped", detail: `Already sent "${tpl.name}" (idempotent)` };
  }

  const sendRes = await adapter.send({
    orgId,
    conversationId: convId,
    channel: "whatsapp",
    recipientPhoneE164: leadRow.contact.primaryPhoneE164,
    recipientWaId: identity?.waId ?? null,
    recipientBsuid: identity?.bsuid ?? null,
    isDemoSeed: leadRow.contact.isDemoSeed,
    kind: "template",
    body: withRera.body,
    templateName: tpl.providerTemplateName ?? tpl.name,
    language: tpl.language,
  });

  await tx.insert(messages).values({
    orgId,
    conversationId: convId,
    templateId: tpl.id,
    channel: "whatsapp",
    direction: "outbound",
    kind: "template",
    status: sendRes.status,
    body: withRera.body,
    renderedVariables: {
      templateName: tpl.name,
      automationRuleId: ruleId,
      reraFooter: withRera.reraFooterText,
    },
    providerMessageId: sendRes.providerMessageId,
    errorCode: sendRes.errorCode ?? null,
    errorMessage: sendRes.errorMessage ?? null,
    clientMessageId,
    sentAt: sendRes.status === "failed" ? null : sendRes.sentAt,
    metadata: { simulated: sendRes.mode === "simulated", automationRuleId: ruleId },
  });

  await tx
    .update(conversations)
    .set({
      lastMessageAt: sendRes.sentAt,
      lastMessagePreview: withRera.body.slice(0, 140),
      updatedAt: now,
    })
    .where(eq(conversations.id, convId));

  await tx.insert(leadEvents).values({
    orgId,
    leadId,
    eventType: "message_sent",
    summary: `Automation sent "${tpl.name}" (${sendRes.mode})`,
    metadata: { ruleId, templateId: tpl.id, status: sendRes.status },
  });

  return sendRes.status === "failed"
    ? {
        status: "failed",
        detail: sendRes.errorMessage ?? "WhatsApp template send failed",
      }
    : {
        status: "executed",
        detail: `Sent template "${tpl.name}" (${sendRes.mode})`,
      };
}

export async function createNotificationsForTargetTx(params: {
  tx: DbTx;
  orgId: string;
  target: "owner" | "manager" | "owner_and_manager" | "assigned_user";
  leadOwnerId: string | null;
  type: string;
  title: string;
  body: string;
  linkUrl: string;
}): Promise<number> {
  const { tx, orgId, target, leadOwnerId } = params;
  const recipientIds = new Set<string>();

  if ((target === "owner" || target === "assigned_user" || target === "owner_and_manager") && leadOwnerId) {
    recipientIds.add(leadOwnerId);
  }

  if (target === "manager" || target === "owner_and_manager" || !leadOwnerId) {
    const roles: Array<"owner_admin" | "manager"> =
      target === "manager" ? ["manager"] : ["owner_admin", "manager"];
    const staff = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.orgId, orgId),
          eq(users.isActive, true),
          inArray(users.role, roles),
        ),
      );
    for (const u of staff) recipientIds.add(u.id);
  }

  if (recipientIds.size === 0) return 0;

  await tx.insert(notifications).values(
    Array.from(recipientIds).map((userId) => ({
      orgId,
      userId,
      type: params.type,
      title: params.title.slice(0, 140),
      body: params.body.slice(0, 300),
      linkUrl: params.linkUrl,
    })),
  );
  return recipientIds.size;
}

export async function executeRemainingActionsTx(params: {
  tx: DbTx;
  orgId: string;
  ruleId: string;
  ruleName: string;
  actions: readonly AutomationAction[];
  leadId?: string | null;
  now: Date;
  jobKeyPrefix?: string;
}): Promise<ActionStepLog[]> {
  const { tx, orgId, ruleId, ruleName, actions, leadId, now } = params;
  const env = getEnv();
  const logs: ActionStepLog[] = [];

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i]!;

    if (action.type === "wait") {
      const remaining = actions.slice(i + 1);
      if (remaining.length === 0) {
        logs.push({
          action,
          status: "skipped",
          detail: "Wait step has no follow-on actions",
        });
        continue;
      }
      const delayMs = computeScaledDelayMs(action.minutes * 60_000, {
        demoMode: env.DEMO_MODE,
        timeScale: env.DEMO_TIME_SCALE,
      });
      const runAt = new Date(now.getTime() + delayMs);
      const idempotencyKey = `${params.jobKeyPrefix ?? `rule:${ruleId}:${leadId ?? "org"}`}:wait:${i}:${Math.floor(now.getTime() / 1000)}`;

      await tx
        .insert(scheduledJobs)
        .values({
          orgId,
          jobType: "automation_delayed_actions",
          idempotencyKey,
          payload: {
            ruleId,
            ruleName,
            leadId: leadId ?? null,
            actions: remaining,
          },
          runAt,
          status: "pending",
        })
        .onConflictDoNothing();

      logs.push({
        action,
        status: "queued",
        detail: `Queued ${remaining.length} action(s) for ${runAt.toISOString()}`,
      });
      break;
    }

    if (action.type === "release_hold") {
      const releasedCount = await releaseExpiredHolds(orgId);
      logs.push({
        action,
        status: "executed",
        detail: `Released ${releasedCount} expired hold(s)`,
      });
      continue;
    }

    if (!leadId) {
      logs.push({
        action,
        status: "skipped",
        detail: "Action requires a target lead context",
      });
      continue;
    }

    const [leadRow] = await tx
      .select()
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)))
      .limit(1);

    if (!leadRow) {
      logs.push({ action, status: "skipped", detail: "Target lead not found" });
      continue;
    }

    if (action.type === "assign") {
      const picked = await selectAdvisorForLeadTx({
        tx,
        orgId,
        lead: {
          preferredLanguage: leadRow.preferredLanguage,
          projectId: leadRow.projectId,
        },
        strategy: action.strategy,
      });
      if (!picked.advisorId) {
        logs.push({ action, status: "skipped", detail: picked.reason });
        continue;
      }
      await tx
        .update(leads)
        .set({ ownerId: picked.advisorId, updatedAt: now })
        .where(eq(leads.id, leadId));
      await tx.insert(leadEvents).values({
        orgId,
        leadId,
        eventType: "assigned",
        summary: `Automation "${ruleName}" assigned to ${picked.advisorName ?? picked.advisorId} (${picked.reason})`,
        metadata: { ruleId, ownerId: picked.advisorId, strategy: action.strategy },
      });
      logs.push({
        action,
        status: "executed",
        detail: `Assigned to ${picked.advisorName ?? picked.advisorId} (${picked.reason})`,
      });
    } else if (action.type === "create_task") {
      const dueMs = computeScaledDelayMs(action.dueMinutes * 60_000, {
        demoMode: env.DEMO_MODE,
        timeScale: env.DEMO_TIME_SCALE,
      });
      await tx.insert(tasks).values({
        orgId,
        leadId,
        assignedToId: leadRow.ownerId,
        title: action.title,
        taskType: action.taskType,
        dueAt: new Date(now.getTime() + dueMs),
        status: "open",
      });
      await tx.insert(leadEvents).values({
        orgId,
        leadId,
        eventType: "task_created",
        summary: `Automation created task: ${action.title}`,
        metadata: { ruleId, taskType: action.taskType },
      });
      logs.push({ action, status: "executed", detail: `Created task "${action.title}"` });
    } else if (action.type === "change_stage") {
      if (leadRow.stage === "booked" || leadRow.stage === "lost") {
        logs.push({
          action,
          status: "skipped",
          detail: `Will not overwrite terminal stage "${leadRow.stage}"`,
        });
        continue;
      }
      await tx
        .update(leads)
        .set({ stage: action.stage, updatedAt: now })
        .where(eq(leads.id, leadId));
      await tx.insert(leadEvents).values({
        orgId,
        leadId,
        eventType: "stage_changed",
        summary: `Automation moved stage from ${leadRow.stage} to ${action.stage}`,
        metadata: { ruleId, from: leadRow.stage, to: action.stage },
      });
      logs.push({
        action,
        status: "executed",
        detail: `Stage updated to ${action.stage}`,
      });
    } else if (action.type === "add_tag") {
      const nextTags = Array.from(new Set([...(leadRow.tags ?? []), action.tag]));
      const changed = nextTags.length !== (leadRow.tags ?? []).length;
      if (changed) {
        await tx
          .update(leads)
          .set({ tags: nextTags, updatedAt: now })
          .where(eq(leads.id, leadId));
        await tx.insert(leadEvents).values({
          orgId,
          leadId,
          eventType: "tag_added",
          summary: `Automation tagged "${action.tag}"`,
          metadata: { ruleId, tag: action.tag },
        });
      }
      logs.push({
        action,
        status: changed ? "executed" : "skipped",
        detail: changed ? `Added tag "${action.tag}"` : `Tag "${action.tag}" already present`,
      });
    } else if (action.type === "notify") {
      const cnt = await createNotificationsForTargetTx({
        tx,
        orgId,
        target: action.target,
        leadOwnerId: leadRow.ownerId,
        type: "automation_alert",
        title: action.title ?? `Automation: ${ruleName}`,
        body: action.body ?? `Rule triggered for ${leadRow.fullName}`,
        linkUrl: `/leads/${leadId}`,
      });
      logs.push({
        action,
        status: cnt > 0 ? "executed" : "skipped",
        detail: `Created ${cnt} notification(s)`,
      });
    } else if (action.type === "send_template") {
      const tplRes = await dispatchAutomatedTemplateStep({
        tx,
        orgId,
        ruleId,
        leadId,
        templateKey: action.templateKey,
        now,
      });
      logs.push({ action, ...tplRes });
    }
  }

  return logs;
}
