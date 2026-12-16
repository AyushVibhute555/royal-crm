import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Explicitly labelled simulated header name for M4b LinkedIn Lead Gen simulation.
 * Do NOT treat this as LinkedIn's production signature scheme; replace this single
 * verification function when implementing real LinkedIn Marketing webhooks.
 */
export const LINKEDIN_SIMULATED_SIGNATURE_HEADER = "x-royal-simulated-signature";
const SIM_PREFIX = "sha256=";

export function signLinkedinSimulatedPayload(
  rawBody: Buffer,
  secret: string,
): string {
  const hex = createHmac("sha256", secret).update(rawBody).digest("hex");
  return `${SIM_PREFIX}${hex}`;
}

export function verifyLinkedinSimulatedSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !signatureHeader) {
    return false;
  }
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith(SIM_PREFIX)) {
    return false;
  }
  const providedHex = trimmed.slice(SIM_PREFIX.length);
  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = createHmac("sha256", secret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(providedHex.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}
