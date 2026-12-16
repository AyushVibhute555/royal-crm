import { AuthorizationError } from "../../middleware/authz.js";

export type ScheduleTemplateId = "full_30d" | "phased" | "loan_assisted" | "custom";

export interface ScheduleTemplateDefinition {
  id: Exclude<ScheduleTemplateId, "custom">;
  name: string;
  description: string;
  isEditableTemplate: true;
  milestones: readonly {
    milestoneName: string;
    percentBps: number;
    offsetDays: number;
  }[];
}

export const DEFAULT_SCHEDULE_TEMPLATES: readonly ScheduleTemplateDefinition[] = [
  {
    id: "full_30d",
    name: "Full Payment in 30 Days",
    description: "Booking token on allotment with remaining balance settled within 30 days.",
    isEditableTemplate: true,
    milestones: [
      { milestoneName: "Booking Token", percentBps: 1000, offsetDays: 0 },
      { milestoneName: "Full Balance (Within 30 Days)", percentBps: 9000, offsetDays: 30 },
    ],
  },
  {
    id: "phased",
    name: "Phased (10% / 40% / 50%)",
    description: "10% token on booking, 40% at agreement within 30 days, 50% at registration.",
    isEditableTemplate: true,
    milestones: [
      { milestoneName: "Booking Token (10%)", percentBps: 1000, offsetDays: 0 },
      { milestoneName: "Agreement Installment (40%)", percentBps: 4000, offsetDays: 30 },
      { milestoneName: "Registration & Handover (50%)", percentBps: 5000, offsetDays: 60 },
    ],
  },
  {
    id: "loan_assisted",
    name: "Loan-Assisted (10% / 20% / 70%)",
    description: "10% token, 20% buyer down payment, 70% on housing/land loan disbursal.",
    isEditableTemplate: true,
    milestones: [
      { milestoneName: "Booking Token (10%)", percentBps: 1000, offsetDays: 0 },
      { milestoneName: "Own Contribution / Down Payment (20%)", percentBps: 2000, offsetDays: 15 },
      { milestoneName: "Bank Loan Disbursal (70%)", percentBps: 7000, offsetDays: 45 },
    ],
  },
] as const;

export const DEFAULT_BOOKING_ACK_TERMS = {
  isTemplate: true as const,
  notice:
    "Editable template text — to be reviewed and finalised by the company's legal counsel before issuing formal sale agreements. This acknowledgement is not a sale agreement.",
  clauses: [
    "Allotments remain subject to verification of cleared funds via banking channels (UPI / NEFT / RTGS / Cheque / Card).",
    "This document acknowledges receipt/commitment against the indicated unit and does not constitute a registered Agreement for Sale or Conveyance Deed.",
    "Registration charges, stamp duty, statutory levies, and association charges (if applicable) are payable separately as applicable at registration.",
    "Cancellations and refund terms are governed by the executed company allotment policy.",
  ],
};

export interface ScheduleMilestoneInput {
  milestoneName: string;
  dueDate: string; // YYYY-MM-DD (date-only, interpreted in Asia/Kolkata)
  amountInr: number;
}

export interface InstallmentRecordInput {
  id: string;
  sortOrder: number;
  milestoneName: string;
  dueDate: string; // YYYY-MM-DD
  amountInr: number;
}

export interface PaymentRecordInput {
  id: string;
  amountInr: number; // positive for payment, negative for reversal
  entryType: "payment" | "reversal";
}

export interface ComputedInstallmentRow extends InstallmentRecordInput {
  paidInr: number;
  remainingInr: number;
  status: "paid" | "partial" | "pending" | "overdue";
}

export interface BookingLedgerSummary {
  agreedPriceInr: number;
  collectedInr: number;
  reversedInr: number;
  netPaidInr: number;
  outstandingInr: number;
  overdueInr: number;
  nextDueDate: string | null;
  nextDueAmountInr: number | null;
  asOfDateIST: string;
  installments: ComputedInstallmentRow[];
}

const IST_OFFSET_MS = 330 * 60_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns the calendar date (YYYY-MM-DD) in Asia/Kolkata (UTC+05:30).
 */
export function getDateStringIST(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Adds integer calendar days to a YYYY-MM-DD date string without timezone drift.
 */
export function addDaysDateString(baseDate: string, days: number): string {
  if (!DATE_RE.test(baseDate)) {
    throw new Error(`Invalid date string "${baseDate}", expected YYYY-MM-DD`);
  }
  const [yStr, mStr, dStr] = baseDate.split("-");
  const utcMidnight = Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + days);
  return new Date(utcMidnight).toISOString().slice(0, 10);
}

export function formatBookingNumber(
  prefix: string,
  fiscalYear: number,
  sequence: number,
): string {
  const cleanPrefix = prefix.trim().toUpperCase() || "RIR";
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error("Booking sequence must be a positive integer");
  }
  return `${cleanPrefix}-${fiscalYear}-${String(sequence).padStart(4, "0")}`;
}

export function formatDocumentNumber(
  fiscalYear: number,
  sequence: number,
): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error("Document sequence must be a positive integer");
  }
  return `DOC-${fiscalYear}-${String(sequence).padStart(4, "0")}`;
}

/**
 * Generates integer-rupee schedule milestones from a template.
 * Any rounding remainder goes strictly to the final milestone so the sum equals `agreedPriceInr`.
 */
export function buildMilestonesFromTemplate(
  agreedPriceInr: number,
  templateId: Exclude<ScheduleTemplateId, "custom">,
  bookingDateIST: string,
  tokenOverrideInr?: number,
): ScheduleMilestoneInput[] {
  if (!Number.isSafeInteger(agreedPriceInr) || agreedPriceInr <= 0) {
    throw new AuthorizationError("Agreed price must be a positive integer", 400);
  }
  const tpl = DEFAULT_SCHEDULE_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) {
    throw new AuthorizationError(`Unknown schedule template: ${templateId}`, 400);
  }

  const milestones: ScheduleMilestoneInput[] = [];
  let allocated = 0;

  if (tokenOverrideInr !== undefined) {
    if (
      !Number.isSafeInteger(tokenOverrideInr) ||
      tokenOverrideInr <= 0 ||
      tokenOverrideInr >= agreedPriceInr
    ) {
      throw new AuthorizationError(
        "Token amount must be positive and strictly less than agreed price when using multi-milestone templates",
        400,
      );
    }
  }

  const parts = tpl.milestones;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    const isLast = i === parts.length - 1;
    let amountInr: number;

    if (isLast) {
      amountInr = agreedPriceInr - allocated;
    } else if (i === 0 && tokenOverrideInr !== undefined) {
      amountInr = tokenOverrideInr;
    } else if (tokenOverrideInr !== undefined && i > 0) {
      const remainingPool = agreedPriceInr - tokenOverrideInr;
      const remainingBps = parts
        .slice(1)
        .reduce((sum, p) => sum + p.percentBps, 0);
      amountInr = Math.floor((remainingPool * part.percentBps) / remainingBps);
    } else {
      amountInr = Math.floor((agreedPriceInr * part.percentBps) / 10_000);
    }

    if (!Number.isSafeInteger(amountInr) || amountInr <= 0) {
      throw new AuthorizationError(
        "Schedule template produced a non-positive milestone amount",
        400,
      );
    }

    allocated += amountInr;
    milestones.push({
      milestoneName: part.milestoneName,
      dueDate: addDaysDateString(bookingDateIST, part.offsetDays),
      amountInr,
    });
  }

  return milestones;
}

/**
 * Validates custom or edited schedule milestones so integer amounts sum strictly to agreedPriceInr.
 */
export function validateScheduleMilestones(
  agreedPriceInr: number,
  milestones: readonly ScheduleMilestoneInput[],
  expectedTokenAmountInr?: number,
): ScheduleMilestoneInput[] {
  if (!Number.isSafeInteger(agreedPriceInr) || agreedPriceInr <= 0) {
    throw new AuthorizationError("Agreed price must be a positive integer rupee value", 400);
  }
  if (milestones.length === 0 || milestones.length > 24) {
    throw new AuthorizationError("Payment schedule must have between 1 and 24 milestones", 400);
  }

  let total = 0;
  const cleaned: ScheduleMilestoneInput[] = [];
  for (let i = 0; i < milestones.length; i += 1) {
    const m = milestones[i]!;
    const name = m.milestoneName.trim();
    if (!name || name.length > 120) {
      throw new AuthorizationError(`Milestone #${i + 1} needs a name (1-120 chars)`, 400);
    }
    if (!DATE_RE.test(m.dueDate)) {
      throw new AuthorizationError(
        `Milestone #${i + 1} dueDate must be a date-only YYYY-MM-DD value`,
        400,
      );
    }
    if (!Number.isSafeInteger(m.amountInr) || m.amountInr <= 0) {
      throw new AuthorizationError(
        `Milestone #${i + 1} amountInr must be a positive integer`,
        400,
      );
    }
    total += m.amountInr;
    cleaned.push({ milestoneName: name, dueDate: m.dueDate, amountInr: m.amountInr });
  }

  if (total !== agreedPriceInr) {
    throw new AuthorizationError(
      `Payment schedule milestones total ₹${total} must equal agreed price ₹${agreedPriceInr}`,
      400,
    );
  }

  if (
    expectedTokenAmountInr !== undefined &&
    cleaned[0]!.amountInr !== expectedTokenAmountInr
  ) {
    throw new AuthorizationError(
      "First milestone (Token) amount must match the stated token amount",
      400,
    );
  }

  return cleaned;
}

/**
 * Evaluates booking discount rules in basis points using exact integer BigInt math.
 * Zero floating-point arithmetic is used in threshold comparisons.
 */
export function evaluateDiscountPolicy(input: {
  basePriceInr: number;
  discountInr: number;
  discountReason?: string | null;
  role: string;
  managerCapBps: number;
}): {
  agreedPriceInr: number;
  discountBps: number;
  exceedsManagerCap: boolean;
} {
  const { basePriceInr, discountInr, discountReason, role, managerCapBps } = input;

  if (!Number.isSafeInteger(basePriceInr) || basePriceInr <= 0) {
    throw new AuthorizationError("Asset base price must be a positive integer", 400);
  }
  if (!Number.isSafeInteger(discountInr) || discountInr < 0) {
    throw new AuthorizationError("Discount must be a non-negative integer rupee amount", 400);
  }
  if (discountInr >= basePriceInr) {
    throw new AuthorizationError("Discount cannot equal or exceed base price", 400);
  }
  if (!Number.isInteger(managerCapBps) || managerCapBps < 0 || managerCapBps > 10_000) {
    throw new AuthorizationError("Invalid manager discount cap configuration (bps)", 400);
  }

  if (discountInr > 0 && (!discountReason || !discountReason.trim())) {
    throw new AuthorizationError("A discount reason is required when applying a discount", 400);
  }

  const exceedsManagerCap =
    BigInt(discountInr) * 10_000n > BigInt(basePriceInr) * BigInt(managerCapBps);

  if (exceedsManagerCap && role !== "owner_admin") {
    const capPctLabel = `${(managerCapBps / 100).toFixed(2).replace(/\.00$/, "")}%`;
    throw new AuthorizationError(
      `Discounts above ${capPctLabel} (${managerCapBps} bps) require Owner / Admin approval`,
      403,
    );
  }

  const discountBps = Number(
    (BigInt(discountInr) * 10_000n) / BigInt(basePriceInr),
  );

  return {
    agreedPriceInr: basePriceInr - discountInr,
    discountBps,
    exceedsManagerCap,
  };
}

/**
 * Allocates net booking payments strictly FIFO by installment dueDate ASC, then sortOrder ASC.
 * Any `installmentId` stored on individual `payments` rows is informational/audit-only
 * and does NOT alter FIFO balance coverage or overdue computation.
 * Overdue status is evaluated strictly against the current calendar date in Asia/Kolkata (IST).
 */
export function computeBookingLedgerSummary(input: {
  agreedPriceInr: number;
  bookingStatus: "confirmed" | "cancelled";
  installments: readonly InstallmentRecordInput[];
  payments: readonly PaymentRecordInput[];
  now?: Date;
}): BookingLedgerSummary {
  const { agreedPriceInr, bookingStatus, installments, payments } = input;
  const asOfDateIST = getDateStringIST(input.now ?? new Date());

  let collectedInr = 0;
  let reversedInr = 0;
  for (const p of payments) {
    if (p.entryType === "payment" && p.amountInr > 0) {
      collectedInr += p.amountInr;
    } else if (p.entryType === "reversal" && p.amountInr < 0) {
      reversedInr += Math.abs(p.amountInr);
    }
  }
  const netPaidInr = collectedInr - reversedInr;
  const outstandingInr = Math.max(0, agreedPriceInr - netPaidInr);

  const ordered = [...installments].sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.sortOrder - b.sortOrder;
  });

  let pool = Math.max(0, netPaidInr);
  let overdueInr = 0;
  let nextDueDate: string | null = null;
  let nextDueAmountInr: number | null = null;

  const computedInstallments: ComputedInstallmentRow[] = ordered.map((inst) => {
    const paidInr = Math.min(inst.amountInr, pool);
    pool -= paidInr;
    const remainingInr = inst.amountInr - paidInr;
    const isPastDue = inst.dueDate < asOfDateIST;

    let status: ComputedInstallmentRow["status"];
    if (remainingInr === 0) {
      status = "paid";
    } else if (bookingStatus === "confirmed" && isPastDue) {
      status = "overdue";
      overdueInr += remainingInr;
    } else if (paidInr > 0) {
      status = "partial";
    } else {
      status = "pending";
    }

    if (bookingStatus === "confirmed" && remainingInr > 0 && nextDueDate === null) {
      nextDueDate = inst.dueDate;
      nextDueAmountInr = remainingInr;
    }

    return {
      ...inst,
      paidInr,
      remainingInr,
      status,
    };
  });

  return {
    agreedPriceInr,
    collectedInr,
    reversedInr,
    netPaidInr,
    outstandingInr,
    overdueInr,
    nextDueDate,
    nextDueAmountInr,
    asOfDateIST,
    installments: computedInstallments,
  };
}
