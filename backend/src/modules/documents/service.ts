import { and, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { getEnv } from "../../config/env.js";
import { getDb, type Database } from "../../db/client.js";
import {
  auditLogs,
  bookingInstallments,
  bookings,
  documents,
  documentSequences,
  leads,
  parcels,
  payments,
  plots,
  projects,
  users,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import {
  computeBookingLedgerSummary,
  formatDocumentNumber,
  getDateStringIST,
} from "../bookings/pricing-schedule.js";
import { getOrgBookingSettings } from "../bookings/repository.js";
import { renderDocumentPdfBuffer } from "./pdf-generator.js";
import type { costSheetBodySchema, projectDocParamsSchema } from "./schemas.js";
import {
  buildBookingAckViewModel,
  buildCostSheetViewModel,
  buildSampleProjectDocViewModel,
} from "./view-models.js";

function assertDocumentsAccess(user: AuthUserContext) {
  if (user.role === "marketing" || !user.orgId) {
    throw new AuthorizationError(
      "Documents are restricted for the Marketing role",
      403,
    );
  }
  return user.orgId;
}

async function allocateNextDocumentNumberTx(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  orgId: string,
  now: Date,
): Promise<string> {
  const fiscalYear = Number(getDateStringIST(now).slice(0, 4));
  const [row] = await tx
    .insert(documentSequences)
    .values({ orgId, fiscalYear, lastSeq: 1 })
    .onConflictDoUpdate({
      target: [documentSequences.orgId, documentSequences.fiscalYear],
      set: { lastSeq: sql`${documentSequences.lastSeq} + 1` },
    })
    .returning({ lastSeq: documentSequences.lastSeq });

  return formatDocumentNumber(fiscalYear, row!.lastSeq);
}

async function resolveActorDisplayName(userId: string): Promise<string> {
  const db = getDb();
  const [u] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u?.name ?? "CRM User";
}

export async function generateCostSheetPdfService(
  user: AuthUserContext,
  body: z.infer<typeof costSheetBodySchema>,
  ipAddress: string | null,
) {
  const orgId = assertDocumentsAccess(user);
  const env = getEnv();
  const db = getDb();
  const now = new Date();
  const generatedByName = await resolveActorDisplayName(user.id);

  const [leadRow] = await db
    .select({
      id: leads.id,
      fullName: leads.fullName,
      ownerId: leads.ownerId,
    })
    .from(leads)
    .where(and(eq(leads.id, body.leadId), eq(leads.orgId, orgId)))
    .limit(1);

  if (!leadRow || (user.role === "agent" && leadRow.ownerId !== user.id)) {
    throw new AuthorizationError("Lead not found", 404);
  }

  let projectId: string;
  let unitCode: string;
  let facing: string | null = null;
  let areaSqft: number;
  let pricePerSqft: number;
  let basicCostInr: number;

  if (body.assetType === "plot") {
    const [plotRow] = await db
      .select()
      .from(plots)
      .where(and(eq(plots.id, body.assetId), eq(plots.orgId, orgId)))
      .limit(1);
    if (!plotRow) {
      throw new AuthorizationError("Plot not found", 404);
    }
    projectId = plotRow.projectId;
    unitCode = plotRow.plotNumber;
    facing = plotRow.facing;
    areaSqft = plotRow.areaSqft;
    pricePerSqft = plotRow.pricePerSqft;
    basicCostInr = plotRow.totalPriceInr;
  } else {
    const [parcelRow] = await db
      .select()
      .from(parcels)
      .where(and(eq(parcels.id, body.assetId), eq(parcels.orgId, orgId)))
      .limit(1);
    if (!parcelRow) {
      throw new AuthorizationError("Parcel not found", 404);
    }
    projectId = parcelRow.projectId;
    unitCode = parcelRow.parcelCode;
    facing = parcelRow.roadAccess;
    areaSqft = parcelRow.areaSqft;
    pricePerSqft = parcelRow.pricePerSqft;
    basicCostInr = parcelRow.totalPriceInr;
  }

  const [[projectRow], orgCfg] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)))
      .limit(1),
    getOrgBookingSettings(orgId),
  ]);

  if (!projectRow) {
    throw new AuthorizationError("Project not found", 404);
  }

  const cleanCharges = body.otherCharges.map((c) => ({
    label: c.label.trim(),
    amountInr: c.amountInr,
  }));

  const documentNumber = await db.transaction(async (tx) => {
    const docNum = await allocateNextDocumentNumberTx(tx, orgId, now);
    await tx.insert(documents).values({
      orgId,
      documentNumber: docNum,
      documentType: "cost_sheet",
      leadId: leadRow.id,
      bookingId: null,
      projectId,
      plotId: body.assetType === "plot" ? body.assetId : null,
      parcelId: body.assetType === "parcel" ? body.assetId : null,
      title: `Cost Sheet — ${projectRow.name} (${body.assetType === "plot" ? `Plot ${unitCode}` : `Parcel ${unitCode}`})`,
      isSample: env.DEMO_MODE,
      metadataJson: {
        assetType: body.assetType,
        areaUnit: body.areaUnit,
        otherChargesCount: cleanCharges.length,
        validityDays: orgCfg.costSheetValidityDays,
      },
      generatedById: user.id,
      generatedAt: now,
    });

    await tx.insert(auditLogs).values({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "document_generated",
      targetType: "cost_sheet",
      targetId: docNum,
      ipAddress,
      metadata: {
        documentNumber: docNum,
        documentType: "cost_sheet",
        leadId: leadRow.id,
        projectId,
        assetType: body.assetType,
        assetId: body.assetId,
      },
    });
    return docNum;
  });

  const viewModel = buildCostSheetViewModel({
    documentNumber,
    generatedAt: now,
    generatedByName,
    demoMode: env.DEMO_MODE,
    projectName: projectRow.name,
    projectCity: projectRow.city,
    projectLocality: projectRow.locality,
    reraStatus: projectRow.reraStatus,
    reraNumber: projectRow.reraNumber,
    reraDeclaration: projectRow.reraDeclaration,
    buyerName: leadRow.fullName,
    assetType: body.assetType,
    unitCode,
    facing,
    areaSqft,
    preferredUnit: body.areaUnit,
    pricePerSqft,
    basicCostInr,
    otherCharges: cleanCharges,
    validityDays: orgCfg.costSheetValidityDays,
  });

  const pdfBuffer = await renderDocumentPdfBuffer(viewModel);
  return { viewModel, pdfBuffer };
}

export async function generateBookingAckPdfService(
  user: AuthUserContext,
  bookingId: string,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "Booking acknowledgement PDFs are restricted to Owners and Managers",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  const orgId = user.orgId;
  const env = getEnv();
  const db = getDb();
  const now = new Date();
  const generatedByName = await resolveActorDisplayName(user.id);

  const [row] = await db
    .select({
      booking: bookings,
      project: projects,
      leadName: leads.fullName,
      plotCode: plots.plotNumber,
      plotAreaSqft: plots.areaSqft,
      parcelCode: parcels.parcelCode,
      parcelAreaSqft: parcels.areaSqft,
    })
    .from(bookings)
    .innerJoin(projects, eq(bookings.projectId, projects.id))
    .innerJoin(leads, eq(bookings.leadId, leads.id))
    .leftJoin(plots, eq(bookings.plotId, plots.id))
    .leftJoin(parcels, eq(bookings.parcelId, parcels.id))
    .where(and(eq(bookings.id, bookingId), eq(bookings.orgId, orgId)))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Booking not found", 404);
  }

  const [instRows, payRows, orgCfg] = await Promise.all([
    db
      .select()
      .from(bookingInstallments)
      .where(eq(bookingInstallments.bookingId, bookingId)),
    db.select().from(payments).where(eq(payments.bookingId, bookingId)),
    getOrgBookingSettings(orgId),
  ]);

  const ledger = computeBookingLedgerSummary({
    agreedPriceInr: row.booking.agreedPriceInr,
    bookingStatus: row.booking.status,
    installments: instRows.map((i) => ({
      id: i.id,
      sortOrder: i.sortOrder,
      milestoneName: i.milestoneName,
      dueDate: i.dueDate,
      amountInr: i.amountInr,
    })),
    payments: payRows.map((p) => ({
      id: p.id,
      amountInr: p.amountInr,
      entryType: p.entryType,
    })),
    now,
  });

  const documentNumber = await db.transaction(async (tx) => {
    const docNum = await allocateNextDocumentNumberTx(tx, orgId, now);
    await tx.insert(documents).values({
      orgId,
      documentNumber: docNum,
      documentType: "booking_acknowledgement",
      leadId: row.booking.leadId,
      bookingId: row.booking.id,
      projectId: row.project.id,
      plotId: row.booking.plotId,
      parcelId: row.booking.parcelId,
      title: `Booking Acknowledgement — ${row.booking.bookingNumber}`,
      isSample: env.DEMO_MODE,
      metadataJson: {
        bookingNumber: row.booking.bookingNumber,
      },
      generatedById: user.id,
      generatedAt: now,
    });

    await tx.insert(auditLogs).values({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "document_generated",
      targetType: "booking_acknowledgement",
      targetId: docNum,
      ipAddress,
      metadata: {
        documentNumber: docNum,
        documentType: "booking_acknowledgement",
        bookingId: row.booking.id,
        bookingNumber: row.booking.bookingNumber,
      },
    });
    return docNum;
  });

  const unitCode =
    row.booking.assetType === "plot"
      ? (row.plotCode ?? "—")
      : (row.parcelCode ?? "—");
  const areaSqft =
    row.booking.assetType === "plot"
      ? (row.plotAreaSqft ?? 0)
      : (row.parcelAreaSqft ?? 0);

  const viewModel = buildBookingAckViewModel({
    documentNumber,
    generatedAt: now,
    generatedByName,
    demoMode: env.DEMO_MODE,
    bookingNumber: row.booking.bookingNumber,
    bookedAt: row.booking.bookedAt,
    projectName: row.project.name,
    projectCity: row.project.city,
    projectLocality: row.project.locality,
    reraStatus: row.project.reraStatus,
    reraNumber: row.project.reraNumber,
    reraDeclaration: row.project.reraDeclaration,
    buyerName: row.leadName,
    assetType: row.booking.assetType === "parcel" ? "parcel" : "plot",
    unitCode,
    areaSqft,
    basePriceInr: row.booking.basePriceInr,
    discountInr: row.booking.discountInr,
    agreedPriceInr: row.booking.agreedPriceInr,
    tokenAmountInr: row.booking.tokenAmountInr,
    netPaidInr: ledger.netPaidInr,
    outstandingInr: ledger.outstandingInr,
    milestones: ledger.installments,
    termsNotice: orgCfg.bookingAckTerms.notice,
    termsClauses: orgCfg.bookingAckTerms.clauses,
    reraLineSnapshot: row.booking.reraLineSnapshot,
    termsNoticeSnapshot: row.booking.termsNoticeSnapshot,
    termsClausesSnapshot: row.booking.termsClausesSnapshot,
  });

  const pdfBuffer = await renderDocumentPdfBuffer(viewModel);
  return { viewModel, pdfBuffer };
}

export async function generateSampleProjectDocPdfService(
  user: AuthUserContext,
  projectId: string,
  kindParam: z.infer<typeof projectDocParamsSchema>["kind"],
  ipAddress: string | null,
) {
  const orgId = assertDocumentsAccess(user);
  const env = getEnv();
  const db = getDb();
  const now = new Date();
  const generatedByName = await resolveActorDisplayName(user.id);

  const [projectRow] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)))
    .limit(1);

  if (!projectRow) {
    throw new AuthorizationError("Project not found", 404);
  }

  const docTypeMap = {
    brochure: "project_brochure",
    "layout-sheet": "project_layout_sheet",
    "approvals-checklist": "project_approvals_checklist",
  } as const;
  const documentType = docTypeMap[kindParam];

  let unitStats = { total: 0, available: 0, hold: 0, booked: 0, sold: 0 };
  let dimensionsSummary: string[] = [];

  if (projectRow.projectType === "plotted_layout") {
    const plotList = await db
      .select({ status: plots.status, dimensionsLabel: plots.dimensionsLabel })
      .from(plots)
      .where(and(eq(plots.projectId, projectId), eq(plots.orgId, orgId)));
    unitStats = {
      total: plotList.length,
      available: plotList.filter((p) => p.status === "available").length,
      hold: plotList.filter((p) => p.status === "hold").length,
      booked: plotList.filter((p) => p.status === "booked").length,
      sold: plotList.filter((p) => p.status === "sold").length,
    };
    dimensionsSummary = Array.from(
      new Set(
        plotList
          .map((p) => p.dimensionsLabel)
          .filter((d): d is string => Boolean(d)),
      ),
    ).slice(0, 6);
  } else {
    const parcelList = await db
      .select({ status: parcels.status, areaSqft: parcels.areaSqft })
      .from(parcels)
      .where(and(eq(parcels.projectId, projectId), eq(parcels.orgId, orgId)));
    unitStats = {
      total: parcelList.length,
      available: parcelList.filter((p) => p.status === "available").length,
      hold: parcelList.filter((p) => p.status === "hold").length,
      booked: parcelList.filter((p) => p.status === "booked").length,
      sold: parcelList.filter((p) => p.status === "sold").length,
    };
    dimensionsSummary = Array.from(
      new Set(
        parcelList.map(
          (p) => `${(p.areaSqft / 43_560).toFixed(1).replace(/\.0$/, "")} acres`,
        ),
      ),
    ).slice(0, 6);
  }

  const documentNumber = await db.transaction(async (tx) => {
    const docNum = await allocateNextDocumentNumberTx(tx, orgId, now);
    await tx.insert(documents).values({
      orgId,
      documentNumber: docNum,
      documentType,
      leadId: null,
      bookingId: null,
      projectId,
      plotId: null,
      parcelId: null,
      title: `SAMPLE ${projectRow.name} — ${kindParam.replace(/-/g, " ")}`,
      isSample: true,
      metadataJson: { kind: kindParam, unitStats },
      generatedById: user.id,
      generatedAt: now,
    });

    await tx.insert(auditLogs).values({
      orgId,
      actorUserId: user.id,
      actorRole: user.role,
      action: "document_generated",
      targetType: documentType,
      targetId: docNum,
      ipAddress,
      metadata: {
        documentNumber: docNum,
        documentType,
        projectId,
        isSample: true,
      },
    });
    return docNum;
  });

  const viewModel = buildSampleProjectDocViewModel({
    kind: documentType,
    documentNumber,
    generatedAt: now,
    generatedByName,
    demoMode: env.DEMO_MODE,
    projectName: projectRow.name,
    projectCity: projectRow.city,
    projectLocality: projectRow.locality,
    projectType: projectRow.projectType,
    reraStatus: projectRow.reraStatus,
    reraNumber: projectRow.reraNumber,
    reraDeclaration: projectRow.reraDeclaration,
    description: projectRow.description ?? "",
    startingPriceInr: projectRow.startingPriceInr ?? 0,
    unitStats,
    dimensionsSummary,
  });

  const pdfBuffer = await renderDocumentPdfBuffer(viewModel);
  return { viewModel, pdfBuffer };
}

export async function listLeadDocumentsService(
  user: AuthUserContext,
  leadId: string,
) {
  const orgId = assertDocumentsAccess(user);
  const db = getDb();

  const [leadRow] = await db
    .select({ id: leads.id, ownerId: leads.ownerId })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)))
    .limit(1);

  if (!leadRow || (user.role === "agent" && leadRow.ownerId !== user.id)) {
    throw new AuthorizationError("Lead not found", 404);
  }

  const rows = await db
    .select({
      doc: documents,
      generatedByName: users.name,
    })
    .from(documents)
    .leftJoin(users, eq(documents.generatedById, users.id))
    .where(and(eq(documents.orgId, orgId), eq(documents.leadId, leadId)))
    .orderBy(desc(documents.generatedAt));

  return {
    items: rows.map(({ doc, generatedByName }) => ({
      id: doc.id,
      documentNumber: doc.documentNumber,
      documentType: doc.documentType,
      title: doc.title,
      isSample: doc.isSample,
      bookingId: doc.bookingId,
      projectId: doc.projectId,
      plotId: doc.plotId,
      parcelId: doc.parcelId,
      generatedAt: doc.generatedAt.toISOString(),
      generatedByName,
    })),
  };
}
