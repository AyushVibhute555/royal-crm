import { AuthorizationError } from "../../middleware/authz.js";

/**
 * Parses a positive decimal rupee string (with up to 2 decimal places)
 * into exact integer paise using string splitting — never IEEE 754 floats.
 */
export function parseRupeesToPaise(raw: string): number {
  const clean = raw.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) {
    throw new AuthorizationError(
      `Invalid rupee amount "${raw}": expected non-negative number with up to 2 decimals`,
      400,
    );
  }
  const [wholePart = "0", fracPart = ""] = clean.split(".");
  const paise = Number(wholePart) * 100 + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new AuthorizationError(`Amount "${raw}" exceeds safe integer range`, 400);
  }
  return paise;
}

export function paiseToRupeesRounded(paise: number): number {
  return Math.round(paise / 100);
}

export function computeCostPerUnitPaise(
  totalSpendPaise: number,
  denominatorCount: number,
): number | null {
  if (denominatorCount <= 0) {
    return null;
  }
  return Math.round(totalSpendPaise / denominatorCount);
}

export function normalizeUtmKey(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (clean.length < 2 || clean.length > 64) {
    throw new AuthorizationError(
      "utmKey must be 2 to 64 characters (a-z, 0-9, -, _)",
      400,
    );
  }
  return clean;
}

export interface BuildUtmLinkInput {
  baseUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent?: string;
  utmTerm?: string;
}

/**
 * Pure UTM URL builder. Accepts only http/https base URLs and sanitizes parameters.
 */
export function buildUtmUrl(input: BuildUtmLinkInput): string {
  let parsed: URL;
  try {
    parsed = new URL(input.baseUrl.trim());
  } catch {
    throw new AuthorizationError("Base URL must be a valid http or https URL", 400);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new AuthorizationError("Base URL protocol must be http or https", 400);
  }

  const sanitizeParam = (v: string) =>
    Array.from(v.trim(), (ch) => {
      const code = ch.charCodeAt(0);
      return code <= 0x1f || code === 0x7f ? "" : ch;
    })
      .join("")
      .slice(0, 100);

  const src = sanitizeParam(input.utmSource);
  const med = sanitizeParam(input.utmMedium);
  const cmp = sanitizeParam(input.utmCampaign);
  if (!src || !med || !cmp) {
    throw new AuthorizationError(
      "utm_source, utm_medium, and utm_campaign are required",
      400,
    );
  }

  parsed.searchParams.set("utm_source", src);
  parsed.searchParams.set("utm_medium", med);
  parsed.searchParams.set("utm_campaign", cmp);
  if (input.utmContent?.trim()) {
    parsed.searchParams.set("utm_content", sanitizeParam(input.utmContent));
  }
  if (input.utmTerm?.trim()) {
    parsed.searchParams.set("utm_term", sanitizeParam(input.utmTerm));
  }
  return parsed.toString();
}
