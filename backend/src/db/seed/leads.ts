import { eq, inArray } from "drizzle-orm";
import type { Database } from "../client.js";
import {
  bookings,
  contactIdentities,
  contacts,
  inventoryHolds,
  leadEvents,
  leads,
  parcels,
  payments,
  plots,
  tasks,
} from "../schema/index.js";
import type { SeededCampaignsResult } from "./campaigns.js";
import { FIRST_NAMES, LAST_NAMES, LOCALITIES, LOST_REASONS } from "./data.js";
import type { SeededProjectsResult } from "./projects.js";
import { DAY_MS, deterministicUuid, HOUR_MS, SEED_ANCHOR, type SeedRng } from "./rng.js";
import type { SeededUsersResult } from "./users.js";

export interface SeededLeadSummary {
  id: string;
  contactId: string;
  fullName: string;
  projectId: string | null;
  ownerId: string | null;
  stage: string;
  source: string;
  preferredLanguage: "en" | "kn" | "hi";
  createdAt: Date;
}

export interface SeededLeadsResult {
  leadsList: SeededLeadSummary[];
  bookedCount: number;
  activeHoldsCount: number;
}

export async function seedLeadsAndBookings(
  db: Database,
  usersResult: SeededUsersResult,
  projectsResult: SeededProjectsResult,
  campaignsResult: SeededCampaignsResult,
  rng: SeedRng,
): Promise<SeededLeadsResult> {
  const { orgId, agentIds } = usersResult;
  const campaignList = Array.from(campaignsResult.campaignsByKey.values());
  const projectList = Array.from(projectsResult.projectsByKey.values());
  const lpList = Array.from(campaignsResult.landingPageIdsBySlug.values());

  const contactRows: (typeof contacts.$inferInsert)[] = [];
  const identityRows: (typeof contactIdentities.$inferInsert)[] = [];
  const leadRows: (typeof leads.$inferInsert)[] = [];
  const eventRows: (typeof leadEvents.$inferInsert)[] = [];
  const taskRows: (typeof tasks.$inferInsert)[] = [];
  const bookingRows: (typeof bookings.$inferInsert)[] = [];
  const paymentRows: (typeof payments.$inferInsert)[] = [];
  const leadsList: SeededLeadSummary[] = [];

  const bookedPlotIds: string[] = [];
  const bookedParcelIds: string[] = [];
  const heldPlotIds: {
    plotId: string;
    leadId: string;
    ownerId: string;
    expiresAt: Date;
  }[] = [];

  const allAvailablePlotsByProj = new Map<string, string[]>();
  for (const [projId, ids] of projectsResult.availablePlotIdsByProject.entries()) {
    allAvailablePlotsByProj.set(projId, [...ids]);
  }
  const availableParcelsByProj = new Map<string, string[]>();
  for (const [projId, ids] of projectsResult.availableParcelIdsByProject.entries()) {
    availableParcelsByProj.set(projId, [...ids]);
  }

  let bookedCount = 0;
  const totalLeads = 480;

  for (let i = 0; i < totalLeads; i += 1) {
    // Distribute across 90 days with weekend spikes
    let dayOffset = rng.int(0, 89);
    const candidateDate = new Date(SEED_ANCHOR.getTime() - dayOffset * DAY_MS);
    const dow = candidateDate.getUTCDay();
    if (dow !== 0 && dow !== 5 && dow !== 6 && rng.chance(0.32)) {
      dayOffset = Math.max(0, dayOffset - ((dow + 2) % 7));
    }
    const createdAt = new Date(
      SEED_ANCHOR.getTime() - dayOffset * DAY_MS - rng.int(0, 18) * HOUR_MS,
    );

    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    const fullName = `${first} ${last}`;
    const loc = rng.weighted(
      LOCALITIES.map((l) => ({ value: l, weight: l.weight })),
    );
    const isNri = loc.city.includes("NRI");
    const preferredLanguage: "en" | "kn" | "hi" = isNri
      ? "en"
      : rng.weighted([
          { value: "en", weight: 58 },
          { value: "kn", weight: 28 },
          { value: "hi", weight: 14 },
        ]);

    const campaign = rng.pick(campaignList);
    const project =
      campaign.projectId
        ? projectList.find((p) => p.id === campaign.projectId) ?? rng.pick(projectList)
        : rng.pick(projectList);

    const isPhonelessChannel =
      i < 16 && (campaign.channel === "whatsapp" || campaign.channel === "meta");
    const phoneE164 = isPhonelessChannel
      ? null
      : `+9190000${String(20000 + i).padStart(5, "0")}`;
    const email = isPhonelessChannel
      ? null
      : `${first.toLowerCase()}.${last.toLowerCase()}.${i + 1}@demo.royalinfra.invalid`;

    const contactId = deterministicUuid(`contact:${i + 1}`);
    const leadId = deterministicUuid(`lead:${i + 1}`);
    const ownerId = agentIds[i % agentIds.length]!;

    // Target funnel: ~78% contacted+, ~36% qualified+, ~22% visit_scheduled+, ~14% visited+, ~4% booked (19)
    let stage:
      | "new"
      | "contacted"
      | "qualified"
      | "visit_scheduled"
      | "visited"
      | "negotiation"
      | "booked"
      | "lost";
    let status: "active" | "won" | "lost" = "active";

    if (i < 19) {
      stage = "booked";
      status = "won";
      bookedCount += 1;
    } else if (i < 38) {
      stage = "negotiation";
    } else if (i < 68) {
      stage = "visited";
    } else if (i < 106) {
      stage = "visit_scheduled";
    } else if (i < 174) {
      stage = "qualified";
    } else if (i < 292) {
      stage = "contacted";
    } else if (i < 376) {
      stage = "lost";
      status = "lost";
    } else {
      stage = "new";
    }

    const score =
      stage === "booked" || stage === "negotiation"
        ? rng.int(78, 96)
        : stage === "visited" || stage === "visit_scheduled"
          ? rng.int(62, 84)
          : stage === "qualified"
            ? rng.int(50, 74)
            : stage === "lost"
              ? rng.int(12, 42)
              : rng.int(22, 58);

    const scoreBand: "hot" | "warm" | "cold" =
      score >= 70 ? "hot" : score >= 45 ? "warm" : "cold";

    const buyerType: "end_user" | "investor" | "nri" | "weekend_home" = isNri
      ? "nri"
      : project.def.projectType === "farm_land"
        ? "weekend_home"
        : rng.chance(0.35)
          ? "investor"
          : "end_user";

    const firstResponseAt =
      stage === "new"
        ? null
        : new Date(createdAt.getTime() + rng.int(5, 180) * 60_000);

    contactRows.push({
      id: contactId,
      orgId,
      fullName,
      primaryPhoneE164: phoneE164,
      email,
      city: loc.city,
      locality: loc.name,
      preferredLanguage,
      isDemoSeed: true,
      isAnonymized: false,
      createdAt,
      updatedAt: createdAt,
    });

    identityRows.push({
      id: deterministicUuid(`identity:${i + 1}`),
      orgId,
      contactId,
      phoneE164,
      waId: phoneE164 ? phoneE164.replace("+", "") : `wa-demo-${i + 1}`,
      bsuid: isPhonelessChannel ? `BSUID-DEMO-${1000 + i}` : null,
      igId: campaign.channel === "meta" && i % 5 === 0 ? `ig-demo-${2000 + i}` : null,
      metaLeadId:
        campaign.channel === "meta"
          ? `90000000000${String(10000 + i)}`
          : null,
      linkedinLeadId:
        campaign.channel === "linkedin" ? `li-demo-${3000 + i}` : null,
      createdAt,
    });

    const projPlots = allAvailablePlotsByProj.get(project.id);
    const chosenPlotId =
      projPlots && projPlots.length > 0 && (stage === "booked" || (stage === "negotiation" && heldPlotIds.length < 10))
        ? projPlots.pop()
        : undefined;

    leadRows.push({
      id: leadId,
      orgId,
      contactId,
      projectId: project.id,
      ownerId,
      campaignId: campaign.id,
      creativeId:
        campaign.creativeIds.length > 0 ? rng.pick(campaign.creativeIds) : null,
      landingPageId:
        campaign.channel === "landing_page" ? rng.pick(lpList) : null,
      fullName,
      budgetMinInr: project.def.projectType === "farm_land" ? "7500000" : "3500000",
      budgetMaxInr: project.def.projectType === "farm_land" ? "16000000" : "9500000",
      preferredLanguage,
      locality: loc.name,
      buyerType,
      stage,
      status,
      lostReason: status === "lost" ? rng.pick(LOST_REASONS) : null,
      lostNote: status === "lost" ? "Logged by assigned advisor during follow-up." : null,
      source: campaign.channel,
      utmSource: campaign.channel,
      utmMedium: campaign.channel === "meta" || campaign.channel === "linkedin" ? "paid_social" : "organic",
      utmCampaign: campaign.key,
      tags: isNri ? ["NRI", "High Budget"] : scoreBand === "hot" ? ["Visit Intent"] : [],
      score,
      scoreBand,
      scoreReasons: [
        `Source: ${campaign.channel}`,
        isNri ? "NRI investor profile" : `Locality: ${loc.name}`,
        stage !== "new" ? "Engaged in qualification" : "Awaiting first touch",
      ],
      interestedPlotIds: chosenPlotId ? [chosenPlotId] : [],
      firstResponseAt,
      lastActivityAt: firstResponseAt ?? createdAt,
      slaBreachedAt:
        stage === "new" && dayOffset >= 1
          ? new Date(createdAt.getTime() + 15 * 60_000)
          : null,
      isDemoSeed: true,
      createdAt,
      updatedAt: firstResponseAt ?? createdAt,
    });

    leadsList.push({
      id: leadId,
      contactId,
      fullName,
      projectId: project.id,
      ownerId,
      stage,
      source: campaign.channel,
      preferredLanguage,
      createdAt,
    });

    eventRows.push({
      id: deterministicUuid(`lead-event:create:${i + 1}`),
      orgId,
      leadId,
      actorId: ownerId,
      eventType: "created",
      summary: `Lead captured via ${campaign.name}`,
      metadata: { channel: campaign.channel, synthetic: true },
      createdAt,
    });

    if (stage !== "new") {
      eventRows.push({
        id: deterministicUuid(`lead-event:stage:${i + 1}`),
        orgId,
        leadId,
        actorId: ownerId,
        eventType: "stage_changed",
        summary: `Stage updated to ${stage}`,
        metadata: { stage },
        createdAt: firstResponseAt ?? createdAt,
      });
    }

    if (i < 120) {
      const completed = stage === "booked" || stage === "lost" || rng.chance(0.55);
      const dueAt = new Date(SEED_ANCHOR.getTime() + rng.int(-5, 7) * DAY_MS);
      taskRows.push({
        id: deterministicUuid(`task:${i + 1}`),
        orgId,
        leadId,
        assignedToId: ownerId,
        createdById: usersResult.managerId,
        title:
          stage === "visit_scheduled"
            ? `Confirm cab pickup with ${first}`
            : `Follow up with ${first} on ${project.def.name}`,
        taskType: stage === "visit_scheduled" ? "visit_confirmation" : "call_follow_up",
        dueAt,
        status: completed ? "completed" : "open",
        completedAt: completed ? new Date(dueAt.getTime() - 2 * HOUR_MS) : null,
        createdAt,
        updatedAt: createdAt,
      });
    }

    if (stage === "booked") {
      const bookingId = deterministicUuid(`booking:${i + 1}`);
      const agreedPrice =
        project.def.projectType === "farm_land" ? 9500000 : 5400000;
      const tokenAmount = 200000;
      const parcelIds = availableParcelsByProj.get(project.id);
      const parcelId =
        !chosenPlotId && parcelIds && parcelIds.length > 0
          ? parcelIds.pop() ?? null
          : null;

      if (chosenPlotId) {
        bookedPlotIds.push(chosenPlotId);
      } else if (parcelId) {
        bookedParcelIds.push(parcelId);
      }

      bookingRows.push({
        id: bookingId,
        orgId,
        leadId,
        projectId: project.id,
        plotId: chosenPlotId ?? null,
        parcelId,
        bookedById: ownerId,
        bookingNumber: `RIR-BK-${String(202601 + i)}`,
        agreedPriceInr: String(agreedPrice),
        tokenAmountInr: String(tokenAmount),
        status: "confirmed",
        bookedAt: new Date(createdAt.getTime() + 4 * DAY_MS),
        createdAt,
      });

      const agreementAmt = Math.round(agreedPrice * 0.25);
      const regAmt = agreedPrice - tokenAmount - agreementAmt;

      paymentRows.push(
        {
          id: deterministicUuid(`payment:${i + 1}:1`),
          orgId,
          bookingId,
          milestoneName: "Booking Token",
          dueDate: new Date(createdAt.getTime() + 4 * DAY_MS),
          amountInr: String(tokenAmount),
          status: "paid",
          paidAt: new Date(createdAt.getTime() + 4 * DAY_MS),
          referenceNo: `UTR-DEMO-${10000 + i}`,
        },
        {
          id: deterministicUuid(`payment:${i + 1}:2`),
          orgId,
          bookingId,
          milestoneName: "Sale Agreement (25%)",
          dueDate: new Date(createdAt.getTime() + 18 * DAY_MS),
          amountInr: String(agreementAmt),
          status: dayOffset > 22 ? "paid" : "pending",
          paidAt: dayOffset > 22 ? new Date(createdAt.getTime() + 17 * DAY_MS) : null,
        },
        {
          id: deterministicUuid(`payment:${i + 1}:3`),
          orgId,
          bookingId,
          milestoneName: "Registration & Handover",
          dueDate: new Date(createdAt.getTime() + 45 * DAY_MS),
          amountInr: String(regAmt),
          status: "pending",
        },
      );
    } else if (chosenPlotId) {
      // Preserve RNG progression; keep seeded holds active for 14 days for demos.
      rng.int(6, 44);
      heldPlotIds.push({
        plotId: chosenPlotId,
        leadId,
        ownerId,
        expiresAt: new Date(SEED_ANCHOR.getTime() + 14 * DAY_MS),
      });
    }
  }

  for (let i = 0; i < contactRows.length; i += 200) {
    await db.insert(contacts).values(contactRows.slice(i, i + 200));
    await db.insert(contactIdentities).values(identityRows.slice(i, i + 200));
    await db.insert(leads).values(leadRows.slice(i, i + 200));
  }
  for (let i = 0; i < eventRows.length; i += 250) {
    await db.insert(leadEvents).values(eventRows.slice(i, i + 250));
  }
  if (taskRows.length > 0) {
    await db.insert(tasks).values(taskRows);
  }
  if (bookingRows.length > 0) {
    await db.insert(bookings).values(bookingRows);
    await db.insert(payments).values(paymentRows);
  }
  if (bookedPlotIds.length > 0) {
    await db
      .update(plots)
      .set({ status: "booked" })
      .where(inArray(plots.id, bookedPlotIds));
  }
  if (bookedParcelIds.length > 0) {
    await db
      .update(parcels)
      .set({ status: "booked" })
      .where(inArray(parcels.id, bookedParcelIds));
  }

  const holdInsertRows: (typeof inventoryHolds.$inferInsert)[] = [];
  for (const held of heldPlotIds) {
    await db
      .update(plots)
      .set({
        status: "hold",
        holdLeadId: held.leadId,
        heldByUserId: held.ownerId,
        holdExpiresAt: held.expiresAt,
      })
      .where(eq(plots.id, held.plotId));
    holdInsertRows.push({
      id: deterministicUuid(`hold:plot:${held.plotId}`),
      orgId,
      assetType: "plot",
      plotId: held.plotId,
      parcelId: null,
      leadId: held.leadId,
      heldByUserId: held.ownerId,
      expiresAt: held.expiresAt,
    });
  }

  // Ensure at least one Gundlupet farm parcel is on hold for 14 days
  const farmProj = projectsResult.projectsByKey.get("royal-farms");
  const farmParcels = farmProj ? availableParcelsByProj.get(farmProj.id) : undefined;
  const farmHoldParcelId = farmParcels?.pop();
  if (farmHoldParcelId && leadsList[19]) {
    const farmHoldExpiresAt = new Date(SEED_ANCHOR.getTime() + 14 * DAY_MS);
    await db
      .update(parcels)
      .set({
        status: "hold",
        holdLeadId: leadsList[19].id,
        heldByUserId: leadsList[19].ownerId,
        holdExpiresAt: farmHoldExpiresAt,
      })
      .where(eq(parcels.id, farmHoldParcelId));
    holdInsertRows.push({
      id: deterministicUuid(`hold:parcel:${farmHoldParcelId}`),
      orgId,
      assetType: "parcel",
      plotId: null,
      parcelId: farmHoldParcelId,
      leadId: leadsList[19].id,
      heldByUserId: leadsList[19].ownerId,
      expiresAt: farmHoldExpiresAt,
    });
  }

  if (holdInsertRows.length > 0) {
    await db.insert(inventoryHolds).values(holdInsertRows);
  }

  return {
    leadsList,
    bookedCount,
    activeHoldsCount: holdInsertRows.length,
  };
}
