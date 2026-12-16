export const AREA_UNITS = [
  "sqft",
  "sqyd",
  "sqm",
  "gunta",
  "cent",
  "acre",
] as const;

export type AreaUnit = (typeof AREA_UNITS)[number];

/** Canonical area storage is sq ft per PROJECT_SPEC.md Section 6. */
export const SQFT_PER_UNIT: Record<AreaUnit, number> = {
  sqft: 1,
  sqyd: 9,
  sqm: 10.7639,
  gunta: 1_089,
  cent: 435.6,
  acre: 43_560,
};

export const UNIT_LABELS: Record<AreaUnit, string> = {
  sqft: "sq ft",
  sqyd: "sq yd",
  sqm: "sq m",
  gunta: "guntas",
  cent: "cents",
  acre: "acres",
};

export function convertFromSqft(areaSqft: number, unit: AreaUnit): number {
  const factor = SQFT_PER_UNIT[unit];
  const raw = areaSqft / factor;
  return unit === "sqft" ? Math.round(raw) : Number(raw.toFixed(2));
}

export function formatAreaInUnit(areaSqft: number, unit: AreaUnit): string {
  const val = convertFromSqft(areaSqft, unit);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: unit === "sqft" ? 0 : 2,
  }).format(val);
  return `${formatted} ${UNIT_LABELS[unit]}`;
}

export function formatAcresAndGuntas(areaSqft: number): string {
  const totalGuntas = Math.round(areaSqft / SQFT_PER_UNIT.gunta);
  const acres = Math.floor(totalGuntas / 40);
  const guntas = totalGuntas % 40;
  if (acres > 0 && guntas > 0) {
    return `${acres} ac ${guntas} guntas`;
  }
  if (acres > 0) {
    return `${acres} ${acres === 1 ? "acre" : "acres"}`;
  }
  return `${guntas} ${guntas === 1 ? "gunta" : "guntas"}`;
}

/**
 * Money rounding rule: all INR amounts are stored as 64-bit integer rupees.
 * Multiplying fractional/decimal area by per-unit rate rounds to the nearest whole rupee.
 */
export function computePlotTotalInr(
  areaSqft: number,
  pricePerSqft: number,
): number {
  return Math.round(areaSqft * pricePerSqft);
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatInr(amount: number): string {
  return inrFormatter.format(Math.round(amount));
}

export function formatInrCompact(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? "-" : "";
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  }
  return formatInr(rounded);
}
