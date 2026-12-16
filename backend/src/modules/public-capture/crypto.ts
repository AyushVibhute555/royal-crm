import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "../../config/env.js";

const FORM_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const MIN_SUBMIT_DELAY_MS = 2_000; // 2 seconds

const CONTEXT_FORM_TOKEN = "royalcrm:public-form-token:v1";
const CONTEXT_PHONE_HASH = "royalcrm:public-phone-hash:v1";
const CONTEXT_IP_HASH = "royalcrm:public-ip-hash:v1";

export function hmacPhone(phoneE164: string, secretOverride?: string): string {
  const secret = secretOverride ?? getEnv().PUBLIC_FORM_SECRET;
  return createHmac("sha256", secret)
    .update(`${CONTEXT_PHONE_HASH}:${phoneE164}`)
    .digest("hex");
}

export function hmacIp(ipAddress: string, secretOverride?: string): string {
  const secret = secretOverride ?? getEnv().PUBLIC_FORM_SECRET;
  return createHmac("sha256", secret)
    .update(`${CONTEXT_IP_HASH}:${ipAddress}`)
    .digest("hex");
}

function signFormPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${CONTEXT_FORM_TOKEN}:${payloadB64}`)
    .digest("base64url");
}

export interface FormTokenPayload {
  slug: string;
  iat: number;
  exp: number;
  nonce: string;
}

export function createFormToken(params: {
  slug: string;
  nowMs?: number;
  secretOverride?: string;
}): { token: string; expiresAt: string; payload: FormTokenPayload } {
  const nowMs = params.nowMs ?? Date.now();
  const secret = params.secretOverride ?? getEnv().PUBLIC_FORM_SECRET;
  const payload: FormTokenPayload = {
    slug: params.slug.toLowerCase(),
    iat: nowMs,
    exp: nowMs + FORM_TOKEN_TTL_MS,
    nonce: randomBytes(8).toString("hex"),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = signFormPayload(payloadB64, secret);
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(payload.exp).toISOString(),
    payload,
  };
}

export type VerifyTokenResult =
  | { ok: true; payload: FormTokenPayload }
  | {
      ok: false;
      code:
        | "INVALID_FORM_TOKEN"
        | "FORM_TOKEN_EXPIRED"
        | "SUBMISSION_TOO_FAST";
      message: string;
    };

export function verifyFormToken(params: {
  token: string;
  expectedSlug: string;
  nowMs?: number;
  minDelayMs?: number;
  secretOverride?: string;
}): VerifyTokenResult {
  const nowMs = params.nowMs ?? Date.now();
  const minDelayMs = params.minDelayMs ?? MIN_SUBMIT_DELAY_MS;
  const secret = params.secretOverride ?? getEnv().PUBLIC_FORM_SECRET;

  const parts = params.token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      ok: false,
      code: "INVALID_FORM_TOKEN",
      message: "Invalid form submission token",
    };
  }
  const [payloadB64, providedSig] = parts;
  const expectedSig = signFormPayload(payloadB64, secret);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return {
      ok: false,
      code: "INVALID_FORM_TOKEN",
      message: "Form token signature verification failed",
    };
  }

  let parsed: FormTokenPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as FormTokenPayload;
  } catch {
    return {
      ok: false,
      code: "INVALID_FORM_TOKEN",
      message: "Malformed form token payload",
    };
  }

  if (
    !parsed ||
    typeof parsed.slug !== "string" ||
    typeof parsed.iat !== "number" ||
    typeof parsed.exp !== "number" ||
    parsed.slug !== params.expectedSlug.toLowerCase()
  ) {
    return {
      ok: false,
      code: "INVALID_FORM_TOKEN",
      message: "Form token does not match this landing page",
    };
  }

  if (nowMs > parsed.exp) {
    return {
      ok: false,
      code: "FORM_TOKEN_EXPIRED",
      message: "Form session expired. Refreshing token and please retry.",
    };
  }

  if (nowMs - parsed.iat < minDelayMs) {
    return {
      ok: false,
      code: "SUBMISSION_TOO_FAST",
      message: "Please wait a moment before submitting the enquiry form.",
    };
  }

  return { ok: true, payload: parsed };
}

export function sanitizeVisitorText(
  raw: string | null | undefined,
  maxLen: number,
): string | null {
  if (!raw) {
    return null;
  }
  // Strip C0/C1 control characters and normalize whitespace; plain text only.
  const withoutControls = Array.from(raw, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || (code >= 0x7f && code <= 0x9f) ? " " : ch;
  }).join("");
  const cleaned = withoutControls.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, maxLen);
}

const KNOWN_CRAWLER_BOT_UA =
  /googlebot|bingbot|yandexbot|baiduspider|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|embedly|quora link preview|applebot|semrushbot|ahrefsbot|mj12bot|petalbot/i;

export function isKnownCrawlerUserAgent(ua: string | undefined): boolean {
  if (!ua) {
    return false;
  }
  return KNOWN_CRAWLER_BOT_UA.test(ua);
}
