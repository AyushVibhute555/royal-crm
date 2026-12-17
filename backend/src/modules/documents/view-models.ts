import {
  addDaysDateString,
  getDateStringIST,
} from "../bookings/pricing-schedule.js";
import {
  formatAcresAndGuntas,
  formatAreaInUnit,
  formatInr,
  type AreaUnit,
} from "../inventory/units-money.js";
import { formatAmountInWordsINR } from "./amount-words.js";

export interface PdfMetaBlock {
  documentNumber: string;
  generatedAtIST: string;
  generatedByName: string;
  watermarkText: string | null;
  filename: string;
}

export interface CostSheetViewModel {
  kind: "cost_sheet";
  meta: PdfMetaBlock;
  title: string;
  projectName: string;
  projectLocation: string;
  reraLine: string;
  buyerName: string; // Strictly name only — no phone or email
  unitLabel: string;
  facingLabel: string;
  areaSqftLabel: string;
  preferredAreaLabel: string;
  ratePerSqftFormatted: string;
  basicCostFormatted: string;
  otherCharges: { label: string; amountFormatted: string }[];
  totalFormatted: string;
  totalInWords: string;
  validityDays: number;
  validUntilDateIST: string;
  indicativeNote: string;
}

export interface BookingAckViewModel {
  kind: "booking_acknowledgement";
  meta: PdfMetaBlock;
  title: string;
  bookingNumber: string;
  bookedDateIST: string;
  projectName: string;
  projectLocation: string;
  reraLine: string;
  buyerName: string; // Strictly name only — no phone or email
  unitLabel: string;
  areaLabel: string;
  basePriceFormatted: string;
  discountFormatted: string;
  agreedPriceFormatted: string;
  agreedPriceInWords: string;
  tokenAmountFormatted: string;
  netPaidFormatted: string;
  outstandingFormatted: string;
  milestones: {
    sortOrder: number;
    milestoneName: string;
    dueDate: string;
    amountFormatted: string;
  }[];
  termsNotice: string;
  termsClauses: string[];
}

export interface SampleProjectDocViewModel {
  kind: "project_brochure" | "project_layout_sheet" | "project_approvals_checklist";
  meta: PdfMetaBlock;
  title: string;
  sampleBadge: "SAMPLE";
  projectName: string;
  projectLocation: string;
  projectTypeLabel: string;
  reraLine: string;
  description: string;
  startingPriceFormatted: string;
  summaryRows: { label: string; value: string }[];
  bulletSections: { heading: string; items: string[] }[];
  sampleDisclaimer: string;
}

export type AnyDocumentViewModel =
  | CostSheetViewModel
  | BookingAckViewModel
  | SampleProjectDocViewModel;

export function formatReraLineText(
  reraStatus: "registered" | "not_applicable",
  reraNumber: string | null,
  reraDeclaration: string | null,
): string {
  if (reraStatus === "registered" && reraNumber) {
    return `RERA Registered: ${reraNumber}`;
  }
  return reraDeclaration
    ? `Not applicable (as declared by company) — ${reraDeclaration}`
    : "Not applicable (as declared by company)";
}

export function formatTimestampIST(date: Date): string {
  const datePart = getDateStringIST(date);
  const timePart = new Date(date.getTime() + 330 * 60_000)
    .toISOString()
    .slice(11, 16);
  return `${datePart} ${timePart} IST`;
}

export function buildCostSheetViewModel(input: {
  documentNumber: string;
  generatedAt: Date;
  generatedByName: string;
  demoMode: boolean;
  projectName: string;
  projectCity: string;
  projectLocality: string;
  reraStatus: "registered" | "not_applicable";
  reraNumber: string | null;
  reraDeclaration: string | null;
  buyerName: string;
  assetType: "plot" | "parcel";
  unitCode: string;
  facing: string | null;
  areaSqft: number;
  preferredUnit: AreaUnit;
  pricePerSqft: number;
  basicCostInr: number;
  otherCharges: { label: string; amountInr: number }[];
  validityDays: number;
}): CostSheetViewModel {
  const otherTotal = input.otherCharges.reduce((s, c) => s + c.amountInr, 0);
  const grandTotal = input.basicCostInr + otherTotal;
  const generatedIST = getDateStringIST(input.generatedAt);

  return {
    kind: "cost_sheet",
    meta: {
      documentNumber: input.documentNumber,
      generatedAtIST: formatTimestampIST(input.generatedAt),
      generatedByName: input.generatedByName,
      watermarkText: input.demoMode ? "SAMPLE, FOR DEMONSTRATION" : null,
      filename: `cost-sheet-${input.documentNumber}.pdf`,
    },
    title: "Indicative Unit Cost Sheet",
    projectName: input.projectName,
    projectLocation: `${input.projectLocality}, ${input.projectCity}`,
    reraLine: formatReraLineText(
      input.reraStatus,
      input.reraNumber,
      input.reraDeclaration,
    ),
    buyerName: input.buyerName,
    unitLabel:
      input.assetType === "plot"
        ? `Plot ${input.unitCode}`
        : `Parcel ${input.unitCode}`,
    facingLabel: input.facing ?? "Estate Access",
    areaSqftLabel: formatAreaInUnit(input.areaSqft, "sqft"),
    preferredAreaLabel:
      input.assetType === "parcel"
        ? formatAcresAndGuntas(input.areaSqft)
        : formatAreaInUnit(input.areaSqft, input.preferredUnit),
    ratePerSqftFormatted: `${formatInr(input.pricePerSqft)} / sq ft`,
    basicCostFormatted: formatInr(input.basicCostInr),
    otherCharges: input.otherCharges.map((c) => ({
      label: c.label,
      amountFormatted: formatInr(c.amountInr),
    })),
    totalFormatted: formatInr(grandTotal),
    totalInWords: formatAmountInWordsINR(grandTotal),
    validityDays: input.validityDays,
    validUntilDateIST: addDaysDateString(generatedIST, input.validityDays),
    indicativeNote:
      "Indicative estimate only, subject to change without prior notice. This cost sheet is not an offer of sale, allotment, or legal agreement.",
  };
}

export function buildBookingAckViewModel(input: {
  documentNumber: string;
  generatedAt: Date;
  generatedByName: string;
  demoMode: boolean;
  bookingNumber: string;
  bookedAt: Date;
  projectName: string;
  projectCity: string;
  projectLocality: string;
  reraStatus: "registered" | "not_applicable";
  reraNumber: string | null;
  reraDeclaration: string | null;
  buyerName: string;
  assetType: "plot" | "parcel";
  unitCode: string;
  areaSqft: number;
  basePriceInr: number;
  discountInr: number;
  agreedPriceInr: number;
  tokenAmountInr: number;
  netPaidInr: number;
  outstandingInr: number;
  milestones: { sortOrder: number; milestoneName: string; dueDate: string; amountInr: number }[];
  termsNotice: string;
  termsClauses: string[];
  reraLineSnapshot?: string | null;
  termsNoticeSnapshot?: string | null;
  termsClausesSnapshot?: string[] | null;
}): BookingAckViewModel {
  return {
    kind: "booking_acknowledgement",
    meta: {
      documentNumber: input.documentNumber,
      generatedAtIST: formatTimestampIST(input.generatedAt),
      generatedByName: input.generatedByName,
      watermarkText: input.demoMode ? "SAMPLE, FOR DEMONSTRATION" : null,
      filename: `booking-ack-${input.documentNumber}.pdf`,
    },
    title: "Booking Acknowledgement",
    bookingNumber: input.bookingNumber,
    bookedDateIST: getDateStringIST(input.bookedAt),
    projectName: input.projectName,
    projectLocation: `${input.projectLocality}, ${input.projectCity}`,
    reraLine: input.reraLineSnapshot ?? formatReraLineText(
      input.reraStatus,
      input.reraNumber,
      input.reraDeclaration,
    ),
    buyerName: input.buyerName,
    unitLabel:
      input.assetType === "plot"
        ? `Plot ${input.unitCode}`
        : `Parcel ${input.unitCode}`,
    areaLabel:
      input.assetType === "parcel"
        ? `${formatAcresAndGuntas(input.areaSqft)} (${formatAreaInUnit(input.areaSqft, "sqft")})`
        : formatAreaInUnit(input.areaSqft, "sqft"),
    basePriceFormatted: formatInr(input.basePriceInr),
    discountFormatted: formatInr(input.discountInr),
    agreedPriceFormatted: formatInr(input.agreedPriceInr),
    agreedPriceInWords: formatAmountInWordsINR(input.agreedPriceInr),
    tokenAmountFormatted: formatInr(input.tokenAmountInr),
    netPaidFormatted: formatInr(input.netPaidInr),
    outstandingFormatted: formatInr(input.outstandingInr),
    milestones: input.milestones.map((m) => ({
      sortOrder: m.sortOrder,
      milestoneName: m.milestoneName,
      dueDate: m.dueDate,
      amountFormatted: formatInr(m.amountInr),
    })),
    termsNotice: input.termsNoticeSnapshot ?? input.termsNotice,
    termsClauses: input.termsClausesSnapshot ?? input.termsClauses,
  };
}

export function buildSampleProjectDocViewModel(input: {
  kind: "project_brochure" | "project_layout_sheet" | "project_approvals_checklist";
  documentNumber: string;
  generatedAt: Date;
  generatedByName: string;
  demoMode: boolean;
  projectName: string;
  projectCity: string;
  projectLocality: string;
  projectType: "plotted_layout" | "farm_land";
  reraStatus: "registered" | "not_applicable";
  reraNumber: string | null;
  reraDeclaration: string | null;
  description: string;
  startingPriceInr: number;
  unitStats: { total: number; available: number; hold: number; booked: number; sold: number };
  dimensionsSummary: string[];
}): SampleProjectDocViewModel {
  const titleMap = {
    project_brochure: "SAMPLE Project Overview Brochure",
    project_layout_sheet: "SAMPLE Master Layout Plan & Inventory Summary",
    project_approvals_checklist: "SAMPLE Regulatory & Approvals Checklist",
  } as const;

  const slugKind = input.kind.replace("project_", "").replace(/_/g, "-");
  const reraLine = formatReraLineText(
    input.reraStatus,
    input.reraNumber,
    input.reraDeclaration,
  );

  const bulletSections =
    input.kind === "project_brochure"
      ? [
          {
            heading: "Community & Infrastructure Highlights (SAMPLE)",
            items: [
              `Project location: ${input.projectLocality}, ${input.projectCity}.`,
              "Planned black-top internal approach roads with avenue plantation and stormwater drainage.",
              "Water supply network, underground power cabling provisions, and boundary demarcation.",
              `Unit dimensions / sizes offered: ${input.dimensionsSummary.join(", ") || "Standard estate layouts"}.`,
            ],
          },
          {
            heading: "Buyer Information Notes",
            items: [
              reraLine,
              "Guided site visits scheduled by appointment with project advisors.",
            ],
          },
        ]
      : input.kind === "project_layout_sheet"
        ? [
            {
              heading: "Layout Inventory Allocation Summary (SAMPLE)",
              items: [
                `Total units in master layout: ${input.unitStats.total}`,
                `Currently Available: ${input.unitStats.available} | Active Holds: ${input.unitStats.hold}`,
                `Booked: ${input.unitStats.booked} | Sold: ${input.unitStats.sold}`,
                `Unit formats: ${input.dimensionsSummary.join(", ") || "Varied estate units"}`,
              ],
            },
            {
              heading: "Planning & Orientation",
              items: [
                "Plot dimensions, facing, and board grid indices reflect live CRM inventory data at time of generation.",
                "Corner units and park-facing parcels carry documented rate differentials where applicable.",
              ],
            },
          ]
        : [
            {
              heading: "Statutory & Title Readiness Checklist (SAMPLE)",
              items: [
                `1. Project Regulatory Declaration: ${reraLine}`,
                "2. Land Conversion & Zoning Clearance (DC / Planning Authority): Verified in sample dossier",
                "3. Encumbrance & Mother Deed Chain (30-year extract): Reference copy in project file",
                "4. Layout Sanction & Road Demarcation Drawing: Approved master plan on record",
              ],
            },
            {
              heading: "Legal Advisory Notice",
              items: [
                "All checklist statuses shown here are SAMPLE illustrative items declared by the company for evaluation only — not legal advice.",
              ],
            },
          ];

  return {
    kind: input.kind,
    meta: {
      documentNumber: input.documentNumber,
      generatedAtIST: formatTimestampIST(input.generatedAt),
      generatedByName: input.generatedByName,
      watermarkText: input.demoMode ? "SAMPLE, FOR DEMONSTRATION" : null,
      filename: `project-${slugKind}-${input.documentNumber}.pdf`,
    },
    title: titleMap[input.kind],
    sampleBadge: "SAMPLE",
    projectName: input.projectName,
    projectLocation: `${input.projectLocality}, ${input.projectCity}`,
    projectTypeLabel:
      input.projectType === "farm_land" ? "Managed Farm Land" : "Plotted Layout",
    reraLine,
    description: input.description,
    startingPriceFormatted: formatInr(input.startingPriceInr),
    summaryRows: [
      { label: "Classification", value: "SAMPLE (Generated from CRM Project Data)" },
      { label: "Total Units", value: String(input.unitStats.total) },
      { label: "Available Units", value: String(input.unitStats.available) },
      { label: "Starting Price", value: formatInr(input.startingPriceInr) },
    ],
    bulletSections,
    sampleDisclaimer:
      "SAMPLE DOCUMENT — Generated dynamically from live project records for demonstration and preliminary information only.",
  };
}
