import type { Database } from "../client.js";
import {
  eventRegistrations,
  events,
  siteVisits,
  visitFeedback,
} from "../schema/index.js";
import type { SeededCampaignsResult } from "./campaigns.js";
import type { SeededLeadsResult } from "./leads.js";
import type { SeededProjectsResult } from "./projects.js";
import { DAY_MS, deterministicUuid, HOUR_MS, type SeedRng } from "./rng.js";

export async function seedEventsAndVisits(
  db: Database,
  orgId: string,
  projectsResult: SeededProjectsResult,
  campaignsResult: SeededCampaignsResult,
  leadsResult: SeededLeadsResult,
  rng: SeedRng,
  seedAnchor: Date,
): Promise<{ eventsCount: number; visitsCount: number }> {
  const eventCampaignId =
    campaignsResult.campaignsByKey.get("property-expos")?.id ?? null;
  const projectIds = Array.from(projectsResult.projectsByKey.values()).map(
    (p) => p.id,
  );

  const eventDefs = [
    { title: "North Bengaluru Plot Showcase · Hebbal", venue: "Courtyard Marriott, Hebbal", city: "Bengaluru", dayOffset: -72 },
    { title: "Mysuru Heritage Weekend Expo", venue: "Radisson Blu Plaza, Mysuru", city: "Mysuru", dayOffset: -58 },
    { title: "Whitefield IT Park Land Investment Meet", venue: "Sheraton Grand, Whitefield", city: "Bengaluru", dayOffset: -44 },
    { title: "Bandipur Farm Estates Investor Brunch", venue: "Taj West End, Bengaluru", city: "Bengaluru", dayOffset: -30 },
    { title: "North Karnataka Property Conclave", venue: "Denissons Hotel, Hubballi", city: "Hubballi", dayOffset: -18 },
    { title: "Jayanagar Family Homebuyers Meet", venue: "La Marvella, Jayanagar", city: "Bengaluru", dayOffset: -6 },
    { title: "Year-End Royal Greens Open House", venue: "Royal Greens Clubhouse, Devanahalli", city: "Bengaluru", dayOffset: 5 },
    { title: "New Year Farm Estate Tour · Gundlupet", venue: "Royal Farms Pavilion, Gundlupet", city: "Gundlupet", dayOffset: 14 },
  ];

  const regRows: (typeof eventRegistrations.$inferInsert)[] = [];

  for (let i = 0; i < eventDefs.length; i += 1) {
    const def = eventDefs[i]!;
    const eventId = deterministicUuid(`event:${i + 1}`);
    const startsAt = new Date(seedAnchor.getTime() + def.dayOffset * DAY_MS);

    await db.insert(events).values({
      id: eventId,
      orgId,
      projectId: projectIds[i % projectIds.length]!,
      campaignId: eventCampaignId,
      title: def.title,
      venue: def.venue,
      city: def.city,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 6 * HOUR_MS),
      capacity: 80,
      budgetInr: "65000",
    });

    for (let r = 0; r < 6; r += 1) {
      const lead = leadsResult.leadsList[(i * 7 + r) % leadsResult.leadsList.length]!;
      const isPast = def.dayOffset < 0;
      regRows.push({
        id: deterministicUuid(`event-reg:${i + 1}:${r + 1}`),
        orgId,
        eventId,
        leadId: lead.id,
        attendeeName: lead.fullName,
        phoneE164: `+9190000${String(20000 + ((i * 7 + r) % 480)).padStart(5, "0")}`,
        qrToken: `RIR-EVT-${i + 1}-${r + 1}-${deterministicUuid(`qr:${i}:${r}`).slice(0, 8)}`,
        checkedInAt: isPast && r < 4 ? startsAt : null,
      });
    }
  }
  await db.insert(eventRegistrations).values(regRows);

  const visitRows: (typeof siteVisits.$inferInsert)[] = [];
  const feedbackRows: (typeof visitFeedback.$inferInsert)[] = [];
  const visitCount = 70;

  for (let i = 0; i < visitCount; i += 1) {
    const lead = leadsResult.leadsList[i % leadsResult.leadsList.length]!;
    const isUpcoming = i < 14;
    const dayShift = isUpcoming ? rng.int(1, 10) : -rng.int(1, 65);
    const scheduledAt = new Date(
      seedAnchor.getTime() + dayShift * DAY_MS + (i % 2 === 0 ? 0 : 4 * HOUR_MS),
    );
    const outcome: "scheduled" | "attended" | "no_show" | "rescheduled" =
      isUpcoming
        ? "scheduled"
        : rng.weighted([
            { value: "attended", weight: 65 },
            { value: "no_show", weight: 20 },
            { value: "rescheduled", weight: 15 },
          ]);

    const visitId = deterministicUuid(`visit:${i + 1}`);
    visitRows.push({
      id: visitId,
      orgId,
      leadId: lead.id,
      projectId: lead.projectId ?? projectIds[0]!,
      assignedToId: lead.ownerId,
      scheduledAt,
      slotLabel: i % 2 === 0 ? "10:30 AM Morning Cab" : "03:00 PM Afternoon Slot",
      capacity: 4,
      pickupPoint: rng.pick(["Hebbal Flyover", "Silk Board", "Whitefield Hope Farm", "Direct to Site"]),
      groupTripId: `TRIP-${Math.floor(i / 4) + 1}`,
      vehicleNotes: "Innova Crysta · Driver assigned 2h prior",
      outcome,
      reminder24hSent: !isUpcoming || dayShift <= 1,
      reminder2hSent: !isUpcoming,
      createdAt: lead.createdAt,
      updatedAt: scheduledAt,
    });

    if (outcome === "attended") {
      feedbackRows.push({
        id: deterministicUuid(`visit-feedback:${i + 1}`),
        orgId,
        siteVisitId: visitId,
        leadId: lead.id,
        rating: rng.int(4, 5),
        interestLevel: rng.pick(["High · Wants corner plot", "High · Comparing 2 plots", "Medium · Reviewing finances"]),
        notes: "Liked road width and gated security. Requested cost sheet.",
        submittedById: lead.ownerId,
        createdAt: new Date(scheduledAt.getTime() + 2 * HOUR_MS),
      });
    }
  }

  await db.insert(siteVisits).values(visitRows);
  if (feedbackRows.length > 0) {
    await db.insert(visitFeedback).values(feedbackRows);
  }

  return { eventsCount: eventDefs.length, visitsCount: visitRows.length };
}
