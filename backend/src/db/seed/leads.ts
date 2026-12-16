import { eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../client.js";
import {
  bookingInstallments,
  bookings,
  bookingSequences,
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
import {
  addDaysDateString,
  buildMilestonesFromTemplate,
  formatBookingNumber,
  getDateStringIST,
  type ScheduleTemplateId,
} from "../../modules/bookings/pricing-schedule.js";
import type { SeededCampaignsResult } from "./campaigns.js";
import { FIRST_NAMES, LAST_NAMES, LOCALITIES, LOST_REASONS } from "./data.js";
import type { SeededProjectsResult } from "./projects.js";
import { DAY_MS, deterministicUuid, HOUR_MS, type SeedRng } from "./rng.js";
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
  installmentsCount: number;
  paymentsCount: number;
}

export async function seedLeadsAndBookings(
  db: Database,
  usersResult: SeededUsersResult,
  projectsResult: SeededProjectsResult,
  campaignsResult: SeededCampaignsResult,
  rng: SeedRng,
  seedAnchor: Date,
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
  const installmentRows: (typeof bookingInstallments.$inferInsert)[] = [];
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
    // Distribute across 90 days with weekend spikes relative to seedAnchor
    let dayOffset = rng.int(0, 89);
    const candidateDate = new Date(seedAnchor.getTime() - dayOffset * DAY_MS);
    const dow = candidateDate.getUTCDay();
    if (dow !== 0 && dow !== 5 && dow !== 6 && rng.chance(0.32)) {
      dayOffset = Math.max(0, dayOffset - ((dow + 2) % 7));
    }
    const createdAt = new Date(
      seedAnchor.getTime() - dayOffset * DAY_MS - rng.int(0, 18) * HOUR_MS,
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
      const dueAt = new Date(seedAnchor.getTime() + rng.int(-5, 7) * DAY_MS);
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

      const assetType = chosenPlotId ? "plot" : "parcel";
      const basePriceInr = chosenPlotId
        ? (projectsResult.plotPricesById.get(chosenPlotId) ?? 5_400_000)
        : parcelId
          ? (projectsResult.parcelPricesById.get(parcelId) ?? 9_500_000)
          : 5_400_000;
      const discountInr = i === 1 || i === 8 ? 50_000 : 0;
      const discountReason =
        discountInr > 0 ? "Early-buyer negotiation approved within policy" : null;
      const agreedPriceInr = basePriceInr - discountInr;

      const todayIST = getDateStringIST(seedAnchor);
      const fiscalYear = Number(todayIST.slice(0, 4));
      let bookedDaysAgo = 5;
      let templateId: Exclude<ScheduleTemplateId, "custom"> = "phased";

      if (i <= 3) {
        // 4 bookings with overdue 2nd installment (booked 38-41 days prior to seedAnchor)
        bookedDaysAgo = 38 + i;
        templateId = "phased";
      } else if (i <= 6) {
        // 3 fully paid bookings
        bookedDaysAgo = 65 + i;
        templateId = i === 4 ? "full_30d" : "phased";
      } else if (i <= 13) {
        // 7 partially paid bookings (current, upcoming due dates)
        bookedDaysAgo = 10 + i;
        templateId = i % 2 === 0 ? "loan_assisted" : "phased";
      } else {
        // 5 token-paid only bookings (upcoming due dates)
        bookedDaysAgo = 3 + (i - 14);
        templateId = i === 18 ? "full_30d" : "phased";
      }

      const bookingDateIST = addDaysDateString(todayIST, -bookedDaysAgo);
      const bookedAt = new Date(seedAnchor.getTime() - bookedDaysAgo * DAY_MS);
      const milestones = buildMilestonesFromTemplate(
        agreedPriceInr,
        templateId,
        bookingDateIST,
      );
      const tokenAmountInr = milestones[0]!.amountInr;
      const bookingNumber = formatBookingNumber("RIR", fiscalYear, i + 1);

      bookingRows.push({
        id: bookingId,
        orgId,
        leadId,
        projectId: project.id,
        assetType,
        plotId: chosenPlotId ?? null,
        parcelId,
        bookedById: ownerId,
        bookingNumber,
        basePriceInr,
        discountInr,
        discountReason,
        agreedPriceInr,
        tokenAmountInr,
        scheduleTemplate: templateId,
        status: "confirmed",
        bookedAt,
        createdAt: bookedAt,
      });

      const createdInstIds: string[] = [];
      milestones.forEach((m, idx) => {
        const instId = deterministicUuid(`installment:${i + 1}:${idx + 1}`);
        createdInstIds.push(instId);
        installmentRows.push({
          id: instId,
          orgId,
          bookingId,
          sortOrder: idx + 1,
          milestoneName: m.milestoneName,
          dueDate: m.dueDate,
          amountInr: m.amountInr,
          createdAt: bookedAt,
        });
      });

      const modes = ["upi", "neft_rtgs", "cheque", "card"] as const;
      // Always record token payment as entry #1
      paymentRows.push({
        id: deterministicUuid(`payment:${i + 1}:1`),
        orgId,
        bookingId,
        installmentId: createdInstIds[0] ?? null,
        entryType: "payment",
        reversesPaymentId: null,
        amountInr: tokenAmountInr,
        paymentMode: i % 2 === 0 ? "upi" : "neft_rtgs",
        referenceNo: `UTR-DEMO-TOK-${10000 + i}`,
        reason: null,
        paidAt: bookedAt,
        recordedById: ownerId,
        createdAt: bookedAt,
      });

      if (i <= 3 && i % 2 === 1 && milestones[1]) {
        // Two of the overdue bookings made a partial payment against installment 2
        const partialAmt = Math.floor(milestones[1].amountInr / 2);
        paymentRows.push({
          id: deterministicUuid(`payment:${i + 1}:2`),
          orgId,
          bookingId,
          installmentId: createdInstIds[1] ?? null,
          entryType: "payment",
          reversesPaymentId: null,
          amountInr: partialAmt,
          paymentMode: "cheque",
          referenceNo: `CHQ-DEMO-${20000 + i}`,
          reason: null,
          paidAt: new Date(bookedAt.getTime() + 18 * DAY_MS),
          recordedById: usersResult.managerId,
          createdAt: new Date(bookedAt.getTime() + 18 * DAY_MS),
        });
      } else if (i >= 4 && i <= 6) {
        // Fully paid: settle every remaining milestone
        for (let mIdx = 1; mIdx < milestones.length; mIdx += 1) {
          const ms = milestones[mIdx]!;
          const payAt = new Date(
            Math.min(
              seedAnchor.getTime() - HOUR_MS,
              bookedAt.getTime() + (mIdx * 20) * DAY_MS,
            ),
          );
          paymentRows.push({
            id: deterministicUuid(`payment:${i + 1}:${mIdx + 1}`),
            orgId,
            bookingId,
            installmentId: createdInstIds[mIdx] ?? null,
            entryType: "payment",
            reversesPaymentId: null,
            amountInr: ms.amountInr,
            paymentMode: modes[(i + mIdx) % modes.length]!,
            referenceNo: `NEFT-DEMO-FULL-${30000 + i * 10 + mIdx}`,
            reason: null,
            paidAt: payAt,
            recordedById: usersResult.ownerId,
            createdAt: payAt,
          });
        }
      } else if (i >= 7 && i <= 10 && milestones[1]) {
        // Early partial/2nd-milestone paid bookings (not overdue)
        const payAt = new Date(bookedAt.getTime() + 7 * DAY_MS);
        const amount =
          i <= 8 ? milestones[1].amountInr : Math.floor(milestones[1].amountInr * 0.5);
        paymentRows.push({
          id: deterministicUuid(`payment:${i + 1}:2`),
          orgId,
          bookingId,
          installmentId: createdInstIds[1] ?? null,
          entryType: "payment",
          reversesPaymentId: null,
          amountInr: amount,
          paymentMode: modes[i % modes.length]!,
          referenceNo: `RTGS-DEMO-${40000 + i}`,
          reason: null,
          paidAt: payAt,
          recordedById: usersResult.managerId,
          createdAt: payAt,
        });
      }
    } else if (chosenPlotId) {
      // Preserve RNG progression; keep seeded holds active for 14 days for demos.
      rng.int(6, 44);
      heldPlotIds.push({
        plotId: chosenPlotId,
        leadId,
        ownerId,
        expiresAt: new Date(seedAnchor.getTime() + 14 * DAY_MS),
      });
    }
  }

  for (let i = 0; i < contactRows.length; i += 200) {
    await db
      .insert(contacts)
      .values(contactRows.slice(i, i + 200))
      .onConflictDoUpdate({
        target: contacts.id,
        set: {
          fullName: sql`excluded.full_name`,
          primaryPhoneE164: sql`excluded.primary_phone_e164`,
          email: sql`excluded.email`,
          locality: sql`excluded.locality`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    await db.insert(contactIdentities).values(identityRows.slice(i, i + 200));
    await db
      .insert(leads)
      .values(leadRows.slice(i, i + 200))
      .onConflictDoUpdate({
        target: leads.id,
        set: {
          projectId: sql`excluded.project_id`,
          ownerId: sql`excluded.owner_id`,
          campaignId: sql`excluded.campaign_id`,
          stage: sql`excluded.stage`,
          status: sql`excluded.status`,
          bookingDetailsPending: false,
          score: sql`excluded.score`,
          scoreBand: sql`excluded.score_band`,
          scoreReasons: sql`excluded.score_reasons`,
          createdAt: sql`excluded.created_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }
  for (let i = 0; i < eventRows.length; i += 250) {
    await db.insert(leadEvents).values(eventRows.slice(i, i + 250));
  }
  if (taskRows.length > 0) {
    await db.insert(tasks).values(taskRows);
  }
  if (bookingRows.length > 0) {
    await db
      .insert(bookings)
      .values(bookingRows)
      .onConflictDoUpdate({
        target: bookings.id,
        set: {
          bookingNumber: sql`excluded.booking_number`,
          basePriceInr: sql`excluded.base_price_inr`,
          discountInr: sql`excluded.discount_inr`,
          discountReason: sql`excluded.discount_reason`,
          agreedPriceInr: sql`excluded.agreed_price_inr`,
          tokenAmountInr: sql`excluded.token_amount_inr`,
          scheduleTemplate: sql`excluded.schedule_template`,
          status: "confirmed",
          cancelledAt: null,
          cancelledById: null,
          cancelReason: null,
          bookedAt: sql`excluded.booked_at`,
        },
      });
    const fiscalYear = Number(getDateStringIST(seedAnchor).slice(0, 4));
    await db
      .insert(bookingSequences)
      .values({ orgId, fiscalYear, lastSeq: bookingRows.length })
      .onConflictDoUpdate({
        target: [bookingSequences.orgId, bookingSequences.fiscalYear],
        set: {
          lastSeq: sql`GREATEST(${bookingSequences.lastSeq}, ${bookingRows.length})`,
        },
      });
  }
  if (installmentRows.length > 0) {
    await db
      .insert(bookingInstallments)
      .values(installmentRows)
      .onConflictDoNothing({ target: bookingInstallments.id });
  }
  if (paymentRows.length > 0) {
    await db
      .insert(payments)
      .values(paymentRows)
      .onConflictDoNothing({ target: payments.id });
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
    const farmHoldExpiresAt = new Date(seedAnchor.getTime() + 14 * DAY_MS);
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
    installmentsCount: installmentRows.length,
    paymentsCount: paymentRows.length,
  };
}
