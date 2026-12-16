export interface EmiInput {
  priceInr: number;
  downPaymentPercent: number;
  annualRatePct: number;
  tenureYears: number;
}

export interface EmiResult {
  downPaymentInr: number;
  principalInr: number;
  monthlyEmiInr: number;
  totalInterestInr: number;
  totalPayableInr: number;
  months: number;
}

/**
 * Pure indicative EMI calculator using exact rupee inputs.
 * Note: Returns integer rounded rupees for display; not a binding loan offer.
 */
export function computeIndicativeEmi(input: EmiInput): EmiResult {
  const safePrice = Math.max(0, Math.round(input.priceInr));
  const safeDownPct = Math.min(95, Math.max(0, input.downPaymentPercent));
  const safeTenure = Math.min(35, Math.max(1, Math.round(input.tenureYears)));
  const months = safeTenure * 12;

  const downPaymentInr = Math.round((safePrice * safeDownPct) / 100);
  const principalInr = Math.max(0, safePrice - downPaymentInr);

  if (principalInr === 0) {
    return {
      downPaymentInr,
      principalInr: 0,
      monthlyEmiInr: 0,
      totalInterestInr: 0,
      totalPayableInr: 0,
      months,
    };
  }

  const safeAnnualRate = Math.max(0, input.annualRatePct);
  if (safeAnnualRate === 0) {
    const monthlyEmiInr = Math.round(principalInr / months);
    return {
      downPaymentInr,
      principalInr,
      monthlyEmiInr,
      totalInterestInr: 0,
      totalPayableInr: principalInr,
      months,
    };
  }

  const monthlyRate = safeAnnualRate / 12 / 100;
  const factor = Math.pow(1 + monthlyRate, months);
  const rawEmi = (principalInr * monthlyRate * factor) / (factor - 1);
  const monthlyEmiInr = Math.round(rawEmi);
  const totalPayableInr = monthlyEmiInr * months;
  const totalInterestInr = Math.max(0, totalPayableInr - principalInr);

  return {
    downPaymentInr,
    principalInr,
    monthlyEmiInr,
    totalInterestInr,
    totalPayableInr,
    months,
  };
}
