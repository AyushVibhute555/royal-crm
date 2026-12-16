import { and, eq, isNotNull, or } from "drizzle-orm";
import type { Database } from "../client.js";
import {
  auditLogs,
  automationRules,
  automationRuns,
  capiEvents,
  consentRecords,
  contactIdentities,
  contacts,
  integrationEvents,
  integrationStatus,
  leads,
  notifications,
  savedViews,
  settings,
  simulatedMetaLeads,
} from "../schema/index.js";
import {
  buildSimulatedCapiPayload,
  DEFAULT_CAPI_STAGE_MAPPING,
} from "../../integrations/capi/payload-builder.js";
import {
  DEFAULT_CONSENT_NOTICE,
} from "../../modules/landing-pages/service.js";
import {
  DEFAULT_BOOKING_ACK_TERMS,
  DEFAULT_SCHEDULE_TEMPLATES,
} from "../../modules/bookings/pricing-schedule.js";
import type { AppEnv } from "../../config/env.js";
import type { SeededLeadsResult } from "./leads.js";
import { deterministicUuid, HOUR_MS } from "./rng.js";
import type { SeededUsersResult } from "./users.js";

export async function seedGovernanceAndAutomations(
  db: Database,
  env: AppEnv,
  usersResult: SeededUsersResult,
  leadsResult: SeededLeadsResult,
  seedAnchor: Date,
): Promise<void> {
  const { orgId, ownerId, managerId, agentIds } = usersResult;

  const rules: (typeof automationRules.$inferInsert)[] = [
    {
      id: deterministicUuid("rule:instant-welcome"),
      orgId,
      name: "Instant Welcome (EN / KN)",
      description: "Sends language-matched brochure template immediately on new lead creation.",
      isEnabled: true,
      trigger: "lead_created",
      conditions: { workingHoursOnly: false },
      actions: [{ type: "send_template", templateKey: "welcome_by_language" }],
      runsCount: 480,
      lastRunAt: seedAnchor,
    },
    {
      id: deterministicUuid("rule:round-robin-assign"),
      orgId,
      name: "Project & Language Fair Rotation",
      description:
        "Assigns incoming leads across active sales advisors by project and language (toggle ON to auto-assign unassigned queue).",
      isEnabled: false,
      trigger: "lead_created",
      conditions: { unassignedOnly: true },
      actions: [{ type: "assign", strategy: "by_language_and_round_robin" }],
      runsCount: 480,
      lastRunAt: seedAnchor,
    },
    {
      id: deterministicUuid("rule:sla-15m"),
      orgId,
      name: "Untouched Lead SLA Alert (15 min)",
      description: "Alerts manager and assigned advisor if a new lead has no response in 15 minutes.",
      isEnabled: true,
      trigger: "no_activity_for",
      conditions: { minutes: 15, stage: "new" },
      actions: [{ type: "notify", target: "owner_and_manager" }],
      runsCount: 42,
      lastRunAt: new Date(seedAnchor.getTime() - 2 * HOUR_MS),
    },
    {
      id: deterministicUuid("rule:followup-cadence"),
      orgId,
      name: "Follow-up Cadence (Day 1, 3, 7)",
      description: "Queues structured follow-up tasks when a lead has not replied.",
      isEnabled: true,
      trigger: "no_activity_for",
      conditions: { days: [1, 3, 7] },
      actions: [{ type: "create_task", title: "Follow up on brochure" }],
      runsCount: 164,
      lastRunAt: seedAnchor,
    },
    {
      id: deterministicUuid("rule:visit-reminders"),
      orgId,
      name: "Site Visit Reminders (24h & 2h)",
      description: "Dispatches pickup location and cab reminder before scheduled visits.",
      isEnabled: true,
      trigger: "visit_in",
      conditions: { hoursBefore: [24, 2] },
      actions: [{ type: "send_template", templateKey: "visit_reminder" }],
      runsCount: 112,
      lastRunAt: seedAnchor,
    },
    {
      id: deterministicUuid("rule:hold-auto-release"),
      orgId,
      name: "Plot Hold Expiry Auto-Release (48h)",
      description: "Releases expired plot holds back to Available and notifies the advisor.",
      isEnabled: true,
      trigger: "hold_expiring",
      conditions: { maxHours: 48 },
      actions: [{ type: "release_hold" }, { type: "notify", target: "owner" }],
      runsCount: 18,
      lastRunAt: new Date(seedAnchor.getTime() - 6 * HOUR_MS),
    },
    {
      id: deterministicUuid("rule:intent-tagger"),
      orgId,
      name: "Rule-Based Keyword Intent Tagger",
      description: "Tags leads matching price, visit, loan, or NRI keywords without AI.",
      isEnabled: true,
      trigger: "message_received",
      conditions: { keywords: ["price", "visit", "loan", "NRI", "corner"] },
      actions: [{ type: "add_tag", tag: "High Intent" }],
      runsCount: 89,
      lastRunAt: seedAnchor,
    },
    {
      id: deterministicUuid("rule:no-show-recovery"),
      orgId,
      name: "Visit No-Show Recovery",
      description: "Schedules a polite follow-up call task when a visit no-show is logged.",
      isEnabled: true,
      trigger: "stage_changed",
      conditions: { stage: "visit_scheduled" },
      actions: [
        {
          type: "create_task",
          title: "Follow up for visit reschedule & cab pickup",
          taskType: "call",
          dueMinutes: 120,
        },
      ],
      runsCount: 14,
      lastRunAt: new Date(seedAnchor.getTime() - 4 * HOUR_MS),
    },
  ];
  await db.insert(automationRules).values(rules);

  const seedNotifs: (typeof notifications.$inferInsert)[] = [
    {
      id: deterministicUuid("notif:sla-1"),
      orgId,
      userId: ownerId,
      type: "sla_breach",
      title: "Untouched lead SLA alert",
      body: "New Meta lead exceeded the 15-minute first-response SLA.",
      linkUrl: `/leads/${leadsResult.leadsList[0]!.id}`,
      isRead: false,
      createdAt: new Date(seedAnchor.getTime() - 1 * HOUR_MS),
    },
    {
      id: deterministicUuid("notif:sla-2"),
      orgId,
      userId: managerId,
      type: "sla_breach",
      title: "Untouched lead SLA alert",
      body: "New LinkedIn lead awaiting advisor touch.",
      linkUrl: `/leads/${leadsResult.leadsList[1]!.id}`,
      isRead: false,
      createdAt: new Date(seedAnchor.getTime() - 2 * HOUR_MS),
    },
    {
      id: deterministicUuid("notif:hold-1"),
      orgId,
      userId: ownerId,
      type: "automation_alert",
      title: "Auto-released expired plot hold",
      body: "Plot hold reached 48h expiry and returned to Available.",
      linkUrl: "/inventory",
      isRead: true,
      createdAt: new Date(seedAnchor.getTime() - 6 * HOUR_MS),
    },
    {
      id: deterministicUuid("notif:cadence-1"),
      orgId,
      userId: agentIds[0]!,
      type: "task_overdue",
      title: "Follow-up task reminder",
      body: "Day-1 brochure follow-up task queued for your active prospect.",
      linkUrl: `/leads/${leadsResult.leadsList[2]!.id}`,
      isRead: false,
      createdAt: new Date(seedAnchor.getTime() - 3 * HOUR_MS),
    },
  ];
  await db.insert(notifications).values(seedNotifs);

  const runRows: (typeof automationRuns.$inferInsert)[] = [];
  for (let i = 0; i < 20; i += 1) {
    const lead = leadsResult.leadsList[i]!;
    const rule = rules[i % rules.length]!;
    runRows.push({
      id: deterministicUuid(`auto-run:${i + 1}`),
      orgId,
      ruleId: rule.id!,
      leadId: lead.id,
      status: "success",
      inputs: { trigger: rule.trigger, leadId: lead.id },
      decisions: { matched: true },
      outcome: `Executed ${rule.name}`,
      executedAt: lead.createdAt,
    });
  }
  await db.insert(automationRuns).values(runRows);

  const consentRows: (typeof consentRecords.$inferInsert)[] =
    leadsResult.leadsList.map((lead, idx) => {
      const isLegacy =
        lead.source === "offline" || (idx % 45 === 0 && lead.stage !== "booked");
      return {
        id: deterministicUuid(`consent:${idx + 1}`),
        orgId,
        contactId: lead.contactId,
        leadId: lead.id,
        source: lead.source,
        channel: isLegacy
          ? "legacy_upload"
          : lead.source === "whatsapp"
            ? "whatsapp"
            : "web_form",
        purpose: "marketing_updates" as const,
        status: isLegacy ? ("legacy_unverified" as const) : ("granted" as const),
        noticeVersion: "v1.0-2026",
        noticeText: isLegacy
          ? "Historical spreadsheet import without verified opt-in (legacy_unverified)."
          : "I authorise Royal Infra Realty to contact me via phone, WhatsApp, or SMS regarding plotted projects.",
        consentedAt: lead.createdAt,
        createdAt: lead.createdAt,
      };
    });
  for (let i = 0; i < consentRows.length; i += 200) {
    await db.insert(consentRecords).values(consentRows.slice(i, i + 200));
  }

  // Query seeded Meta & LinkedIn identities for realistic CAPI hashes + historical integration_events
  const identityLeadRows = await db
    .select({
      leadId: leads.id,
      stage: leads.stage,
      fullName: leads.fullName,
      locality: leads.locality,
      createdAt: leads.createdAt,
      phone: contacts.primaryPhoneE164,
      email: contacts.email,
      city: contacts.city,
      metaLeadId: contactIdentities.metaLeadId,
      linkedinLeadId: contactIdentities.linkedinLeadId,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .innerJoin(contactIdentities, eq(contactIdentities.contactId, contacts.id))
    .where(
      and(
        eq(leads.orgId, orgId),
        or(
          isNotNull(contactIdentities.metaLeadId),
          isNotNull(contactIdentities.linkedinLeadId),
        ),
      ),
    );

  // Simulated CAPI events ONLY for leads with a meta_lead_id at mapped stages (no raw PII)
  const seenCapiPairs = new Set<string>();
  const capiRows: (typeof capiEvents.$inferInsert)[] = [];
  for (const row of identityLeadRows) {
    if (!row.metaLeadId) continue;
    const eventName = DEFAULT_CAPI_STAGE_MAPPING[row.stage];
    if (!eventName) continue;
    const pairKey = `${row.leadId}:${eventName}`;
    if (seenCapiPairs.has(pairKey)) continue;
    seenCapiPairs.add(pairKey);

    const eventId = deterministicUuid(`capi:ev:${pairKey}`);
    const payload = buildSimulatedCapiPayload({
      eventName,
      eventId,
      eventTimeSec: Math.floor(row.createdAt.getTime() / 1000),
      leadId: row.leadId,
      stage: row.stage,
      fullName: row.fullName,
      phoneE164: row.phone,
      email: row.email,
      city: row.city,
      locality: row.locality,
    });
    capiRows.push({
      id: deterministicUuid(`capi:${pairKey}`),
      orgId,
      leadId: row.leadId,
      eventId,
      eventName,
      stage: row.stage,
      payload,
      mode: "simulated",
      status: "simulated",
      createdAt: row.createdAt,
    });
    if (capiRows.length >= 35) break;
  }
  if (capiRows.length > 0) {
    await db.insert(capiEvents).values(capiRows);
  }

  // Seed 10 historical webhook integration_events + 1 replayable failed simulated_meta_lead
  const metaSeedRows = identityLeadRows.filter((r) => Boolean(r.metaLeadId)).slice(0, 6);
  const liSeedRows = identityLeadRows.filter((r) => Boolean(r.linkedinLeadId)).slice(0, 3);
  const simReplayLeadgenId = "9988776655443321";

  await db.insert(simulatedMetaLeads).values({
    id: deterministicUuid(`sim-meta:${simReplayLeadgenId}`),
    orgId,
    leadgenId: simReplayLeadgenId,
    formId: "FORM-META-DEVANAHALLI",
    formName: "Devanahalli Plots Priority List",
    pageId: "PAGE-ROYAL-CRM-DEMO",
    campaignExtId: "DEMO-CMP-META-ROYAL-GREENS",
    adsetExtId: "ADSET-NORTH-BLR",
    adExtId: "DEMO-AD-META-ROYAL-GREENS-1",
    fullName: "Praveen Kumar Shetty",
    phone: "+919000778899",
    email: "praveen.shetty.demo@demo.royalinfra.invalid",
    city: "Bengaluru",
    locality: "Devanahalli",
    budgetText: "₹60L - ₹85L",
    preferredLanguage: "en",
    fieldData: {
      full_name: "Praveen Kumar Shetty",
      phone_number: "+919000778899",
      email: "praveen.shetty.demo@demo.royalinfra.invalid",
      locality: "Devanahalli",
    },
    createdTime: new Date(seedAnchor.getTime() - 3 * HOUR_MS),
  });

  const histEvents: (typeof integrationEvents.$inferInsert)[] = [
    ...metaSeedRows.map((r, idx) => ({
      id: deterministicUuid(`int-ev:meta:${idx + 1}`),
      orgId,
      provider: "meta_leads",
      eventKey: r.metaLeadId!,
      payload: {
        object: "page",
        entry: [
          {
            id: "PAGE-ROYAL-CRM-DEMO",
            time: Math.floor(r.createdAt.getTime() / 1000),
            changes: [
              {
                field: "leadgen",
                value: {
                  leadgen_id: r.metaLeadId!,
                  form_id: "FORM-META-RG-01",
                  campaign_id: "DEMO-CMP-META-ROYAL-GREENS",
                  ad_id: "DEMO-AD-META-ROYAL-GREENS-1",
                  full_name: r.fullName,
                  phone_number: r.phone ?? "+919000000000",
                  email: r.email ?? "masked@example.invalid",
                },
              },
            ],
          },
        ],
      },
      status: idx === 5 ? ("duplicate" as const) : ("processed" as const),
      error: null,
      receivedAt: r.createdAt,
      processedAt: new Date(r.createdAt.getTime() + 1200),
      replayCount: 0,
    })),
    ...liSeedRows.map((r, idx) => ({
      id: deterministicUuid(`int-ev:li:${idx + 1}`),
      orgId,
      provider: "linkedin_leads",
      eventKey: r.linkedinLeadId!,
      payload: {
        leadgenResponseId: r.linkedinLeadId!,
        formId: "LI-NRI-ESTATES-01",
        campaignId: "DEMO-CMP-LINKEDIN-NRI-FARMS",
        creativeId: "DEMO-AD-LINKEDIN-NRI-FARMS-1",
        fullName: r.fullName,
        phone: r.phone ?? "+919000000001",
        email: r.email ?? "masked.li@example.invalid",
        locality: r.locality ?? "Dubai",
      },
      status: "processed" as const,
      error: null,
      receivedAt: r.createdAt,
      processedAt: new Date(r.createdAt.getTime() + 1500),
      replayCount: 0,
    })),
    {
      id: deterministicUuid("int-ev:meta:failed-replay-1"),
      orgId,
      provider: "meta_leads",
      eventKey: simReplayLeadgenId,
      payload: {
        object: "page",
        entry: [
          {
            id: "PAGE-ROYAL-CRM-DEMO",
            time: Math.floor((seedAnchor.getTime() - 3 * HOUR_MS) / 1000),
            changes: [
              {
                field: "leadgen",
                value: {
                  leadgen_id: simReplayLeadgenId,
                  form_id: "FORM-META-DEVANAHALLI",
                  campaign_id: "DEMO-CMP-META-ROYAL-GREENS",
                  ad_id: "DEMO-AD-META-ROYAL-GREENS-1",
                },
              },
            ],
          },
        ],
      },
      status: "failed",
      error: "Transient simulated timeout during historical replay demo; ready to replay.",
      receivedAt: new Date(seedAnchor.getTime() - 3 * HOUR_MS),
      processedAt: new Date(seedAnchor.getTime() - 3 * HOUR_MS + 1000),
      replayCount: 0,
    },
  ];
  if (histEvents.length > 0) {
    await db.insert(integrationEvents).values(histEvents);
  }

  // Append-only audit_logs: insert deterministic initial rows via onConflictDoNothing
  const seedAuditRows: (typeof auditLogs.$inferInsert)[] = [
    {
      id: deterministicUuid("audit:seed:1"),
      orgId,
      actorUserId: ownerId,
      actorRole: "owner_admin",
      action: "setting_change",
      targetType: "settings",
      targetId: "masking_policy",
      reason: "Enabled agent phone masking (25 reveals/day limit)",
      createdAt: new Date(seedAnchor.getTime() - 48 * HOUR_MS),
    },
    {
      id: deterministicUuid("audit:seed:2"),
      orgId,
      actorUserId: agentIds[0]!,
      actorRole: "agent",
      action: "reveal",
      targetType: "lead",
      targetId: leadsResult.leadsList[0]!.id,
      reason: "Confirmed cab pickup slot before site visit",
      createdAt: new Date(seedAnchor.getTime() - 20 * HOUR_MS),
    },
    {
      id: deterministicUuid("audit:seed:3"),
      orgId,
      actorUserId: managerId,
      actorRole: "manager",
      action: "stage_change",
      targetType: "lead",
      targetId: leadsResult.leadsList[1]!.id,
      reason: "Moved to Booked after token UTR verification",
      createdAt: new Date(seedAnchor.getTime() - 10 * HOUR_MS),
    },
  ];
  await db.insert(auditLogs).values(seedAuditRows).onConflictDoNothing();

  const settingEntries = [
    { key: "sla_untouched_minutes", value: { minutes: 15 } },
    { key: "working_hours_ist", value: { start: "09:30", end: "19:00", days: [1, 2, 3, 4, 5, 6] } },
    { key: "daily_reveal_limit", value: { limit: 25 } },
    { key: "manager_export_approved", value: { approved: false } },
    { key: "default_area_unit", value: { unit: "sqft" } },
    { key: "default_hold_hours", value: { hours: 48 } },
    { key: "max_hold_hours", value: { hours: 168 } },
    { key: "max_agent_holds", value: { limit: 3 } },
    { key: "booking_number_prefix", value: { prefix: "RIR" } },
    { key: "max_discount_bps_manager", value: { bps: 200 } },
    { key: "cost_sheet_validity_days", value: { days: 7 } },
    {
      key: "payment_schedule_templates",
      value: {
        label: "editable templates",
        templates: DEFAULT_SCHEDULE_TEMPLATES,
      },
    },
    { key: "booking_ack_terms", value: DEFAULT_BOOKING_ACK_TERMS },
    { key: "public_whatsapp_number", value: { number: "+918040009000" } },
    { key: "public_consent_notice", value: DEFAULT_CONSENT_NOTICE },
    { key: "capi_stage_mapping", value: DEFAULT_CAPI_STAGE_MAPPING },
    { key: "integration_event_retention_days", value: { days: 90 } },
  ];
  for (const entry of settingEntries) {
    await db.insert(settings).values({
      id: deterministicUuid(`setting:${entry.key}`),
      orgId,
      key: entry.key,
      value: entry.value,
      updatedById: ownerId,
    });
  }

  const integrations: (typeof integrationStatus.$inferInsert)[] = [
    {
      id: deterministicUuid("int:whatsapp"),
      orgId,
      provider: "whatsapp_cloud",
      displayName: "WhatsApp Cloud API",
      mode: env.WHATSAPP_MODE === "live" && env.WHATSAPP_ACCESS_TOKEN ? "live" : "not_connected",
      lastTestedAt: null,
      lastEventAt: null,
      configSummary: { graphVersion: env.META_GRAPH_VERSION, note: "Arrives in M5" },
    },
    {
      id: deterministicUuid("int:meta-leads"),
      orgId,
      provider: "meta_lead_ads",
      displayName: "Meta Lead Ads",
      mode: "simulated",
      lastTestedAt: seedAnchor,
      lastEventAt: seedAnchor,
      configSummary: { graphVersion: env.META_GRAPH_VERSION },
    },
    {
      id: deterministicUuid("int:meta-capi"),
      orgId,
      provider: "meta_capi",
      displayName: "Meta Conversions API",
      mode: "simulated",
      lastTestedAt: seedAnchor,
      lastEventAt: seedAnchor,
      configSummary: { stages: ["qualified", "visited", "booked"] },
    },
    {
      id: deterministicUuid("int:ig-messenger"),
      orgId,
      provider: "instagram_messenger",
      displayName: "Instagram & Messenger",
      mode: "simulated",
      lastTestedAt: seedAnchor,
      lastEventAt: seedAnchor,
    },
    {
      id: deterministicUuid("int:linkedin"),
      orgId,
      provider: "linkedin_lead_gen",
      displayName: "LinkedIn Lead Gen Forms",
      mode: "simulated",
      lastTestedAt: seedAnchor,
      lastEventAt: seedAnchor,
      configSummary: { note: "Simulated capture active; live API needs LinkedIn Marketing approval" },
    },
  ];
  await db.insert(integrationStatus).values(integrations);

  await db.insert(savedViews).values([
    {
      id: deterministicUuid("view:hot-leads"),
      orgId,
      userId: ownerId,
      entityType: "leads",
      name: "Hot Priority Leads",
      filtersJson: { stage: "qualified" },
      columnsJson: ["name", "phone", "project", "stage", "score", "owner", "createdAt"],
      sortJson: { sortBy: "score", sortDir: "desc" },
      isShared: true,
    },
    {
      id: deterministicUuid("view:untouched-new"),
      orgId,
      userId: ownerId,
      entityType: "leads",
      name: "Untouched New Leads",
      filtersJson: { stage: "new" },
      columnsJson: ["name", "phone", "source", "locality", "project", "owner", "createdAt"],
      sortJson: { sortBy: "createdAt", sortDir: "desc" },
      isShared: true,
    },
  ]);
}
