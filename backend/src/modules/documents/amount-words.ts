export const MAX_SUPPORTED_INR = 9_99_99_99_999; // 999 Crore 99 Lakh 99 Thousand 9 Hundred 99

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
] as const;

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
] as const;

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n]!;
  const ten = Math.floor(n / 10);
  const rem = n % 10;
  return rem === 0 ? TENS[ten]! : `${TENS[ten]}-${ONES[rem]}`;
}

function threeDigitsToWords(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }
  if (rem > 0) {
    parts.push(twoDigitsToWords(rem));
  }
  return parts.join(" ");
}

/**
 * Formats a non-negative integer rupee amount into words using the Indian numbering system
 * (Crore, Lakh, Thousand, Hundred). Rejects negatives, non-integers, and values above MAX_SUPPORTED_INR.
 */
export function formatAmountInWordsINR(amount: number): string {
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    !Number.isSafeInteger(amount)
  ) {
    throw new RangeError("Amount in words requires a finite integer rupee value");
  }
  if (amount < 0) {
    throw new RangeError("Amount in words cannot be negative");
  }
  if (amount > MAX_SUPPORTED_INR) {
    throw new RangeError(
      `Amount exceeds supported maximum (${MAX_SUPPORTED_INR})`,
    );
  }

  if (amount === 0) {
    return "Zero Rupees Only";
  }
  if (amount === 1) {
    return "One Rupee Only";
  }

  const parts: string[] = [];
  let remaining = amount;

  const crore = Math.floor(remaining / 1_00_00_000);
  remaining %= 1_00_00_000;
  if (crore > 0) {
    parts.push(`${threeDigitsToWords(crore)} Crore`);
  }

  const lakh = Math.floor(remaining / 1_00_000);
  remaining %= 1_00_000;
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(remaining / 1_000);
  remaining %= 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  }

  if (remaining > 0) {
    parts.push(threeDigitsToWords(remaining));
  }

  return `${parts.join(" ")} Rupees Only`;
}
