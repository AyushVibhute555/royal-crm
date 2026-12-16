import type { UserRole } from "../../middleware/authz.js";
import { maskPhone } from "../leads/masking.js";

/**
 * Formats a Date into YYYY-MM-DD in Asia/Kolkata (IST) so slot grouping and
 * capacity checks align with Indian business days.
 */
export function getIstDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Enforces slot capacity when scheduling or rescheduling a site visit.
 */
export function hasRemainingSlotCapacity(params: {
  activeBookingsCount: number;
  slotCapacity: number;
}): boolean {
  return params.activeBookingsCount < Math.max(1, params.slotCapacity);
}

/**
 * Returns masked phone for Agents; unmasked for Owner/Manager.
 */
export function serializeVisitPhone(
  phoneE164: string | null | undefined,
  role: UserRole,
): { phone: string | null; isMasked: boolean } {
  const shouldMask = role !== "owner_admin" && role !== "manager";
  return {
    phone: shouldMask ? maskPhone(phoneE164) : (phoneE164 ?? null),
    isMasked: shouldMask,
  };
}
