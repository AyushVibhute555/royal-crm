import { count, eq, sql } from "drizzle-orm";
import { closePool, getDb } from "../client.js";
import {
  adSpendDaily,
  automationRules,
  automationRuns,
  bookingInstallments,
  campaigns,
  capiEvents,
  consentRecords,
  contactIdentities,
  conversationReads,
  conversations,
  creatives,
  documents,
  eventRegistrations,
  events,
  integrationEvents,
  integrationStatus,
  inventoryHolds,
  landingPages,
  leadEvents,
  leads,
  messages,
  messageTemplates,
  notifications,
  payments,
  savedReplies,
  savedViews,
  scheduledJobs,
  settings,
  simulatedMetaLeads,
  siteVisits,
  tasks,
  visitFeedback,
} from "../schema/index.js";
import { getEnv, type AppEnv } from "../../config/env.js";
import { seedCampaignsAndLandingPages } from "./campaigns.js";
import { seedEventsAndVisits } from "./events-visits.js";
import { seedGovernanceAndAutomations } from "./governance.js";
import { seedInboxAndTemplates } from "./inbox.js";
import { seedLeadsAndBookings } from "./leads.js";
import { seedProjects } from "./projects.js";
import { createRng, resolveSeedAnchor } from "./rng.js";
import { seedOrganizationAndUsers } from "./users.js";

export function assertSeedAllowed(env: AppEnv): string {
  if (!env.DEMO_MODE) {
    throw new Error(
      "Refusing to run demo seed: DEMO_MODE must be set to true.",
    );
  }
  const password = env.DEMO_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error(
      "Refusing to run demo seed: DEMO_PASSWORD in .env must be at least 8 characters.",
    );
  }
  return password;
}

async function clearOrgDemoDomainData(orgId: string) {
  const db = getDb();
  // Delete in reverse dependency order; never touch append-only tables
  // (`audit_logs`, `payments`, `booking_installments`) or FK-referenced core
  // records (`bookings`, `leads`, `contacts`, `plots`, `parcels`, `projects`),
  // which are upserted idempotently via deterministic UUIDs.
  // For a full wipe including append-only tables, use `resetAndReseedDemoData()`.
  await db.delete(visitFeedback).where(eq(visitFeedback.orgId, orgId));
  await db.delete(siteVisits).where(eq(siteVisits.orgId, orgId));
  await db.delete(eventRegistrations).where(eq(eventRegistrations.orgId, orgId));
  await db.delete(events).where(eq(events.orgId, orgId));
  await db.delete(conversationReads).where(eq(conversationReads.orgId, orgId));
  await db.delete(savedReplies).where(eq(savedReplies.orgId, orgId));
  await db.delete(messages).where(eq(messages.orgId, orgId));
  await db.delete(messageTemplates).where(eq(messageTemplates.orgId, orgId));
  await db.delete(conversations).where(eq(conversations.orgId, orgId));
  await db.delete(documents).where(eq(documents.orgId, orgId));
  await db.delete(tasks).where(eq(tasks.orgId, orgId));
  await db.delete(leadEvents).where(eq(leadEvents.orgId, orgId));
  await db.delete(consentRecords).where(eq(consentRecords.orgId, orgId));
  await db.delete(capiEvents).where(eq(capiEvents.orgId, orgId));
  await db.delete(automationRuns).where(eq(automationRuns.orgId, orgId));
  await db.delete(automationRules).where(eq(automationRules.orgId, orgId));
  await db.delete(scheduledJobs).where(eq(scheduledJobs.orgId, orgId));
  await db.delete(notifications).where(eq(notifications.orgId, orgId));
  await db.delete(contactIdentities).where(eq(contactIdentities.orgId, orgId));
  await db.delete(adSpendDaily).where(eq(adSpendDaily.orgId, orgId));
  await db.delete(creatives).where(eq(creatives.orgId, orgId));
  await db.delete(landingPages).where(eq(landingPages.orgId, orgId));
  await db.delete(campaigns).where(eq(campaigns.orgId, orgId));
  await db.delete(inventoryHolds).where(eq(inventoryHolds.orgId, orgId));
  await db.delete(settings).where(eq(settings.orgId, orgId));
  await db.delete(savedViews).where(eq(savedViews.orgId, orgId));
  await db.delete(integrationEvents).where(eq(integrationEvents.orgId, orgId));
  await db.delete(simulatedMetaLeads).where(eq(simulatedMetaLeads.orgId, orgId));
  await db.delete(integrationStatus).where(eq(integrationStatus.orgId, orgId));
}

export async function runDemoSeed() {
  const env = getEnv();
  const demoPassword = assertSeedAllowed(env);
  const db = getDb();
  const rng = createRng(20261215);
  const seedAnchor = resolveSeedAnchor(env);

  const usersResult = await seedOrganizationAndUsers(db, demoPassword);
  await clearOrgDemoDomainData(usersResult.orgId);

  const projectsResult = await seedProjects(db, usersResult.orgId, rng);
  const campaignsResult = await seedCampaignsAndLandingPages(
    db,
    usersResult.orgId,
    projectsResult,
    rng,
    seedAnchor,
  );
  const leadsResult = await seedLeadsAndBookings(
    db,
    usersResult,
    projectsResult,
    campaignsResult,
    rng,
    seedAnchor,
  );

  // Sync published landing page submission & view counts to match seeded landing-page leads
  const linkedLpCounts = await db
    .select({
      landingPageId: leads.landingPageId,
      cnt: count(),
    })
    .from(leads)
    .where(eq(leads.orgId, usersResult.orgId))
    .groupBy(leads.landingPageId);
  const lpSubMap = new Map(
    linkedLpCounts
      .filter((r) => Boolean(r.landingPageId))
      .map((r) => [r.landingPageId!, Number(r.cnt)]),
  );
  for (const [slug, lpId] of campaignsResult.landingPageIdsBySlug.entries()) {
    const subs = lpSubMap.get(lpId) ?? 0;
    const isDraft = slug.endsWith("-draft");
    await db
      .update(landingPages)
      .set({
        submissionsCount: isDraft ? 0 : subs,
        viewsCount: isDraft ? 0 : Math.max(subs * 24, 180),
      })
      .where(sql`${landingPages.id} = ${lpId}`);
  }
  const inboxResult = await seedInboxAndTemplates(
    db,
    usersResult.orgId,
    usersResult,
    leadsResult,
    rng,
    seedAnchor,
  );
  const evResult = await seedEventsAndVisits(
    db,
    usersResult.orgId,
    projectsResult,
    campaignsResult,
    leadsResult,
    rng,
    seedAnchor,
  );
  await seedGovernanceAndAutomations(
    db,
    env,
    usersResult,
    leadsResult,
    seedAnchor,
  );

  const [[instRow], [payRow], [intEvRow], [capiEvRow], [ruleRow], [runRow]] =
    await Promise.all([
      db
        .select({ value: count() })
        .from(bookingInstallments)
        .where(eq(bookingInstallments.orgId, usersResult.orgId)),
      db
        .select({ value: count() })
        .from(payments)
        .where(eq(payments.orgId, usersResult.orgId)),
      db
        .select({ value: count() })
        .from(integrationEvents)
        .where(eq(integrationEvents.orgId, usersResult.orgId)),
      db
        .select({ value: count() })
        .from(capiEvents)
        .where(eq(capiEvents.orgId, usersResult.orgId)),
      db
        .select({ value: count() })
        .from(automationRules)
        .where(eq(automationRules.orgId, usersResult.orgId)),
      db
        .select({ value: count() })
        .from(automationRuns)
        .where(eq(automationRuns.orgId, usersResult.orgId)),
    ]);

  return {
    orgId: usersResult.orgId,
    seedAnchorISO: seedAnchor.toISOString(),
    users: usersResult.usersByKey.size,
    projects: projectsResult.projectsByKey.size,
    plots: projectsResult.totalPlots,
    parcels: projectsResult.totalParcels,
    activeHolds: leadsResult.activeHoldsCount,
    campaigns: campaignsResult.campaignsCount,
    creatives: campaignsResult.creativesCount,
    adSpendRows: campaignsResult.adSpendCount,
    landingPages: campaignsResult.landingPagesCount,
    leads: leadsResult.leadsList.length,
    bookings: leadsResult.bookedCount,
    installments: Number(instRow?.value ?? 0),
    payments: Number(payRow?.value ?? 0),
    conversations: inboxResult.conversationsCount,
    messages: inboxResult.messagesCount,
    templates: inboxResult.templatesCount,
    savedReplies: inboxResult.savedRepliesCount,
    events: evResult.eventsCount,
    visits: evResult.visitsCount,
    integrationEvents: Number(intEvRow?.value ?? 0),
    capiEvents: Number(capiEvRow?.value ?? 0),
    automationRules: Number(ruleRow?.value ?? 0),
    automationRuns: Number(runRow?.value ?? 0),
  };
}

const isCliEntry = process.argv[1]?.replace(/\\/g, "/").endsWith("seed/index.ts");
if (isCliEntry) {
  runDemoSeed()
    .then(async (summary) => {
      console.log("Demo seed complete:", JSON.stringify(summary));
      await closePool();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error(
        "Demo seed failed:",
        error instanceof Error ? error.message : error,
      );
      await closePool().catch(() => {});
      process.exit(1);
    });
}
