import { AuthorizationError } from "../../middleware/authz.js";

export type ConsentStatusValue =
  | "granted"
  | "legacy_unverified"
  | "revoked"
  | "missing";

export type ConsentPurposeValue = "enquiry_contact" | "marketing_updates";

export interface ConsentCheckInput {
  status: ConsentStatusValue | null | undefined;
  purpose: ConsentPurposeValue | null | undefined;
}

function normalizeInput(
  input: ConsentStatusValue | ConsentCheckInput | null | undefined,
  explicitPurpose?: ConsentPurposeValue | null,
): ConsentCheckInput {
  if (input && typeof input === "object") {
    return input;
  }
  return { status: input, purpose: explicitPurpose ?? null };
}

/**
 * Future outbound marketing sends (templates, campaigns, automated broadcasts)
 * strictly require explicit `status === "granted"` AND `purpose === "marketing_updates"`.
 */
export function canSendOutboundMarketing(
  input: ConsentStatusValue | ConsentCheckInput | null | undefined,
  explicitPurpose?: ConsentPurposeValue | null,
): boolean {
  const { status, purpose } = normalizeInput(input, explicitPurpose);
  return status === "granted" && purpose === "marketing_updates";
}

export function assertOutboundMarketingConsent(
  input: ConsentStatusValue | ConsentCheckInput | null | undefined,
  context = "outbound marketing",
  explicitPurpose?: ConsentPurposeValue | null,
): void {
  const { status, purpose } = normalizeInput(input, explicitPurpose);
  if (!canSendOutboundMarketing({ status, purpose })) {
    throw new AuthorizationError(
      `Cannot execute ${context}: buyer consent is status="${status ?? "missing"}", purpose="${purpose ?? "missing"}" (requires status="granted" and purpose="marketing_updates").`,
      403,
    );
  }
}

/**
 * Replies to a buyer's own enquiry require `status === "granted"` with
 * `purpose === "enquiry_contact"` (or `"marketing_updates"`).
 */
export function canReplyToEnquiry(
  input: ConsentStatusValue | ConsentCheckInput | null | undefined,
  explicitPurpose?: ConsentPurposeValue | null,
): boolean {
  const { status, purpose } = normalizeInput(input, explicitPurpose);
  return (
    status === "granted" &&
    (purpose === "enquiry_contact" || purpose === "marketing_updates")
  );
}

export function assertEnquiryReplyConsent(
  input: ConsentStatusValue | ConsentCheckInput | null | undefined,
  context = "enquiry reply",
  explicitPurpose?: ConsentPurposeValue | null,
): void {
  const { status, purpose } = normalizeInput(input, explicitPurpose);
  if (!canReplyToEnquiry({ status, purpose })) {
    throw new AuthorizationError(
      `Cannot execute ${context}: buyer consent is status="${status ?? "missing"}", purpose="${purpose ?? "missing"}" (requires granted enquiry_contact consent).`,
      403,
    );
  }
}
