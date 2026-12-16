import { createHmac, timingSafeEqual } from "node:crypto";

const SHA256_PREFIX = "sha256=";

export function signMetaHubPayload(rawBody: Buffer, appSecret: string): string {
  const hex = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return `${SHA256_PREFIX}${hex}`;
}

/**
 * Verifies Meta's X-Hub-Signature-256 directly over exact raw HTTP body bytes
 * using constant-time comparison (lengths checked before crypto.timingSafeEqual).
 */
export function verifyMetaHubSignature256(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string | undefined,
): boolean {
  if (!appSecret || !signatureHeader) {
    return false;
  }
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith(SHA256_PREFIX)) {
    return false;
  }
  const providedHex = trimmed.slice(SHA256_PREFIX.length);
  if (!/^[a-fA-F0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(providedHex.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}
