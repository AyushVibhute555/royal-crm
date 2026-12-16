import { AuthorizationError } from "../../middleware/authz.js";

export type ConsentStatusValue =
  | "granted"
  | "legacy_unverified"
  | "revoked"
  | "missing";

/**
 * Future outbound marketing sends (templates, campaigns, automated sequences)
 * are strictly gated on explicit `"granted"` buyer consent.
 */
export function canSendOutboundMarketing(
  status: ConsentStatusValue | null | undefined,
): boolean {
  return status === "granted";
}

export function assertOutboundMarketingConsent(
  status: ConsentStatusValue | null | undefined,
  context = "outbound marketing",
): void {
  if (!canSendOutboundMarketing(status)) {
    throw new AuthorizationError(
      `Cannot execute ${context}: buyer consent status is "${status ?? "missing"}" (requires "granted").`,
      403,
    );
  }
}
