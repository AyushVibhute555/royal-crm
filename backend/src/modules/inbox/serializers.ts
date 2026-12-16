import type { UserRole } from "../../middleware/authz.js";
import { maskEmail, maskPhone } from "../leads/masking.js";

export interface RawInboxContact {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  isDemoSeed: boolean;
}

export interface SerializedInboxContact {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  isMasked: boolean;
  isDemoSeed: boolean;
}

/**
 * Serializes contact fields inside Inbox responses per Section 5 RBAC:
 * Agents never receive unmasked phones or emails in API JSON.
 */
export function serializeInboxContactForRole(
  contact: RawInboxContact,
  role: UserRole,
): SerializedInboxContact {
  const isMasked = role !== "owner_admin" && role !== "manager";
  return {
    id: contact.id,
    fullName: contact.fullName,
    phone: isMasked ? maskPhone(contact.phone) : contact.phone,
    email: isMasked ? maskEmail(contact.email) : contact.email,
    isMasked,
    isDemoSeed: contact.isDemoSeed,
  };
}
