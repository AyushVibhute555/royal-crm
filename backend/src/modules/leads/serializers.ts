import { maskEmail, maskPhone } from "./masking.js";
import { SCORE_METHODOLOGY_LABEL } from "./scoring.js";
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
  scoreReasons?: string[];
  budgetMinInr?: string | null;
  budgetMaxInr?: string | null;
  tags?: string[];
  bookingDetailsPending?: boolean;
  lostReason?: string | null;
  lostNote?: string | null;
  ownerId: string | null;
  ownerName?: string | null;
  projectId: string | null;
  projectName?: string | null;
  campaignId?: string | null;
  campaignName?: string | null;
  lastActivityAt?: Date;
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
  scoreReasons: string[];
  scoreLabel: string;
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  tags: string[];
  bookingDetailsPending: boolean;
  lostReason: string | null;
  lostNote: string | null;
  ownerId: string | null;
  ownerName: string | null;
  projectId: string | null;
  projectName: string | null;
  campaignId: string | null;
  campaignName: string | null;
  lastActivityAt: string;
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

  const maskedPhone =
    contact.primaryPhoneE164 ? maskPhone(contact.primaryPhoneE164) : "••••••••••";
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
    scoreReasons: lead.scoreReasons ?? [],
    scoreLabel: SCORE_METHODOLOGY_LABEL,
    budgetMinInr: lead.budgetMinInr ? Number(lead.budgetMinInr) : null,
    budgetMaxInr: lead.budgetMaxInr ? Number(lead.budgetMaxInr) : null,
    tags: lead.tags ?? [],
    bookingDetailsPending: Boolean(lead.bookingDetailsPending),
    lostReason: lead.lostReason ?? null,
    lostNote: lead.lostNote ?? null,
    ownerId: lead.ownerId,
    ownerName: lead.ownerName ?? null,
    projectId: lead.projectId,
    projectName: lead.projectName ?? null,
    campaignId: lead.campaignId ?? null,
    campaignName: lead.campaignName ?? null,
    lastActivityAt: (lead.lastActivityAt ?? lead.createdAt).toISOString(),
    createdAt: lead.createdAt.toISOString(),
    contact: serializeContactForRole(lead.contact, role, options),
  };
}
