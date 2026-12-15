import { maskEmail, maskPhone } from "./masking.js";
import { getRolePermissions, type UserRole } from "../../middleware/authz.js";

export interface RawContactRecord {
  id: string;
  fullName: string;
  primaryPhoneE164: string | null;
  email: string | null;
  city?: string | null;
  locality?: string | null;
  preferredLanguage?: string;
}

export interface SerializedContact {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  maskedPhone: string | null;
  maskedEmail: string | null;
  canReveal: boolean;
  city: string | null;
  locality: string | null;
  preferredLanguage: string | null;
}

export interface RawLeadRecord {
  id: string;
  fullName: string;
  stage: string;
  status: string;
  source: string;
  locality: string | null;
  preferredLanguage: string;
  buyerType: string;
  score: number;
  scoreBand: string;
  ownerId: string | null;
  projectId: string | null;
  createdAt: Date;
  contact: RawContactRecord;
}

export interface SerializedLead {
  id: string;
  fullName: string | null;
  stage: string;
  status: string;
  source: string;
  locality: string | null;
  preferredLanguage: string;
  buyerType: string;
  score: number;
  scoreBand: string;
  ownerId: string | null;
  projectId: string | null;
  createdAt: string;
  contact: SerializedContact;
}

export function serializeContactForRole(
  contact: RawContactRecord,
  role: UserRole,
  options?: { revealed?: boolean },
): SerializedContact {
  const perms = getRolePermissions(role);

  if (perms.contactVisibility === "never") {
    return {
      id: contact.id,
      fullName: null,
      phone: null,
      email: null,
      maskedPhone: null,
      maskedEmail: null,
      canReveal: false,
      city: contact.city ?? null,
      locality: contact.locality ?? null,
      preferredLanguage: contact.preferredLanguage ?? null,
    };
  }

  const maskedPhone = maskPhone(contact.primaryPhoneE164);
  const maskedEmail = maskEmail(contact.email);

  if (perms.contactVisibility === "full") {
    return {
      id: contact.id,
      fullName: contact.fullName,
      phone: contact.primaryPhoneE164,
      email: contact.email,
      maskedPhone,
      maskedEmail,
      canReveal: false,
      city: contact.city ?? null,
      locality: contact.locality ?? null,
      preferredLanguage: contact.preferredLanguage ?? null,
    };
  }

  const isRevealed = Boolean(options?.revealed);
  return {
    id: contact.id,
    fullName: contact.fullName,
    phone: isRevealed ? contact.primaryPhoneE164 : null,
    email: isRevealed ? contact.email : null,
    maskedPhone,
    maskedEmail,
    canReveal: !isRevealed,
    city: contact.city ?? null,
    locality: contact.locality ?? null,
    preferredLanguage: contact.preferredLanguage ?? null,
  };
}

export function serializeLeadForRole(
  lead: RawLeadRecord,
  role: UserRole,
  options?: { revealed?: boolean },
): SerializedLead {
  const perms = getRolePermissions(role);
  return {
    id: lead.id,
    fullName: perms.contactVisibility === "never" ? null : lead.fullName,
    stage: lead.stage,
    status: lead.status,
    source: lead.source,
    locality: lead.locality,
    preferredLanguage: lead.preferredLanguage,
    buyerType: lead.buyerType,
    score: lead.score,
    scoreBand: lead.scoreBand,
    ownerId: lead.ownerId,
    projectId: lead.projectId,
    createdAt: lead.createdAt.toISOString(),
    contact: serializeContactForRole(lead.contact, role, options),
  };
}
