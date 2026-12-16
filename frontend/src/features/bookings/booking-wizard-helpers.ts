export const ALLOWED_PAYMENT_MODES = [
  { value: "upi", label: "UPI" },
  { value: "neft_rtgs", label: "NEFT / RTGS" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Debit / Credit Card" },
  { value: "other", label: "Other Banking Channel" },
] as const;

export type AllowedPaymentMode = (typeof ALLOWED_PAYMENT_MODES)[number]["value"];

export function getPaymentModeLabel(mode: string): string {
  const hit = ALLOWED_PAYMENT_MODES.find((m) => m.value === mode);
  return hit ? hit.label : mode.toUpperCase();
}

export function getTodayISTClient(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

export function addDaysDateStrClient(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

export interface WizardMilestone {
  milestoneName: string;
  dueDate: string;
  amountInr: number;
}

export function allocateMilestonesForWizard(
  agreedPriceInr: number,
  parts: readonly { milestoneName: string; percentBps: number; offsetDays: number }[],
  tokenAmountInr?: number,
): WizardMilestone[] {
  const todayIST = getTodayISTClient();
  const rows: WizardMilestone[] = [];
  let allocated = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    const isLast = i === parts.length - 1;
    let amountInr: number;

    if (isLast) {
      amountInr = Math.max(1, agreedPriceInr - allocated);
    } else if (i === 0 && tokenAmountInr && tokenAmountInr > 0 && tokenAmountInr < agreedPriceInr) {
      amountInr = tokenAmountInr;
    } else if (tokenAmountInr && tokenAmountInr > 0 && tokenAmountInr < agreedPriceInr && i > 0) {
      const pool = agreedPriceInr - tokenAmountInr;
      const remBps = parts.slice(1).reduce((s, p) => s + p.percentBps, 0);
      amountInr = Math.max(1, Math.floor((pool * part.percentBps) / remBps));
    } else {
      amountInr = Math.max(1, Math.floor((agreedPriceInr * part.percentBps) / 10_000));
    }

    allocated += amountInr;
    rows.push({
      milestoneName: part.milestoneName,
      dueDate: addDaysDateStrClient(todayIST, part.offsetDays),
      amountInr,
    });
  }
  return rows;
}
