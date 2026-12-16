import { eq } from "drizzle-orm";
import { closePool, getDb } from "../client.js";
import {
  adSpendDaily,
  automationRules,
  automationRuns,
  bookings,
  campaigns,
  capiEvents,
  consentRecords,
  contactIdentities,
  contacts,
  conversations,
  creatives,
  eventRegistrations,
  events,
  integrationStatus,
  inventoryHolds,
  landingPages,
  layouts,
  leadEvents,
  leads,
  messages,
  messageTemplates,
  notifications,
  parcels,
  payments,
  plots,
  projects,
  savedViews,
  scheduledJobs,
  settings,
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
import { createRng } from "./rng.js";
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
  // Delete in reverse dependency order; never touch audit_logs (append-only trigger).
  await db.delete(visitFeedback).where(eq(visitFeedback.orgId, orgId));
  await db.delete(siteVisits).where(eq(siteVisits.orgId, orgId));
  await db.delete(eventRegistrations).where(eq(eventRegistrations.orgId, orgId));
  await db.delete(events).where(eq(events.orgId, orgId));
  await db.delete(messages).where(eq(messages.orgId, orgId));
  await db.delete(messageTemplates).where(eq(messageTemplates.orgId, orgId));
  await db.delete(conversations).where(eq(conversations.orgId, orgId));
  await db.delete(payments).where(eq(payments.orgId, orgId));
  await db.delete(bookings).where(eq(bookings.orgId, orgId));
  await db.delete(tasks).where(eq(tasks.orgId, orgId));
  await db.delete(leadEvents).where(eq(leadEvents.orgId, orgId));
  await db.delete(consentRecords).where(eq(consentRecords.orgId, orgId));
  await db.delete(capiEvents).where(eq(capiEvents.orgId, orgId));
  await db.delete(automationRuns).where(eq(automationRuns.orgId, orgId));
  await db.delete(automationRules).where(eq(automationRules.orgId, orgId));
  await db.delete(scheduledJobs).where(eq(scheduledJobs.orgId, orgId));
  await db.delete(notifications).where(eq(notifications.orgId, orgId));
  await db.delete(leads).where(eq(leads.orgId, orgId));
  await db.delete(contactIdentities).where(eq(contactIdentities.orgId, orgId));
  await db.delete(contacts).where(eq(contacts.orgId, orgId));
  await db.delete(adSpendDaily).where(eq(adSpendDaily.orgId, orgId));
  await db.delete(creatives).where(eq(creatives.orgId, orgId));
  await db.delete(landingPages).where(eq(landingPages.orgId, orgId));
  await db.delete(campaigns).where(eq(campaigns.orgId, orgId));
  await db.delete(inventoryHolds).where(eq(inventoryHolds.orgId, orgId));
  await db.delete(plots).where(eq(plots.orgId, orgId));
  await db.delete(parcels).where(eq(parcels.orgId, orgId));
  await db.delete(layouts).where(eq(layouts.orgId, orgId));
  await db.delete(projects).where(eq(projects.orgId, orgId));
  await db.delete(settings).where(eq(settings.orgId, orgId));
  await db.delete(savedViews).where(eq(savedViews.orgId, orgId));
  await db.delete(integrationStatus).where(eq(integrationStatus.orgId, orgId));
}

export async function runDemoSeed() {
  const env = getEnv();
  const demoPassword = assertSeedAllowed(env);
  const db = getDb();
  const rng = createRng(20261215);

  const usersResult = await seedOrganizationAndUsers(db, demoPassword);
  await clearOrgDemoDomainData(usersResult.orgId);

  const projectsResult = await seedProjects(db, usersResult.orgId, rng);
  const campaignsResult = await seedCampaignsAndLandingPages(
    db,
    usersResult.orgId,
    projectsResult,
    rng,
  );
  const leadsResult = await seedLeadsAndBookings(
    db,
    usersResult,
    projectsResult,
    campaignsResult,
    rng,
  );
  const inboxResult = await seedInboxAndTemplates(
    db,
    usersResult.orgId,
    leadsResult,
    rng,
  );
  const evResult = await seedEventsAndVisits(
    db,
    usersResult.orgId,
    projectsResult,
    campaignsResult,
    leadsResult,
    rng,
  );
  await seedGovernanceAndAutomations(db, env, usersResult, leadsResult);

  return {
    orgId: usersResult.orgId,
    users: usersResult.usersByKey.size,
    projects: projectsResult.projectsByKey.size,
    plots: projectsResult.totalPlots,
    parcels: projectsResult.totalParcels,
    activeHolds: leadsResult.activeHoldsCount,
    leads: leadsResult.leadsList.length,
    bookings: leadsResult.bookedCount,
    conversations: inboxResult.conversationsCount,
    events: evResult.eventsCount,
    visits: evResult.visitsCount,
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
