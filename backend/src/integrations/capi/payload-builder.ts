import { createHash, randomUUID } from "node:crypto";

/**
 * Meta Conversions API Customer Information Parameters Normalization & SHA-256 Rules.
 * Reference: Meta for Developers — Conversions API Customer Information Parameters
 * https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters
 *
 * Rules applied strictly before SHA-256 hex hashing:
 * - Email (`em`): trim whitespace and lowercase.
 * - Phone (`ph`): digits only including country code, strip leading zeros (`+91 98450...` -> `9198450...`).
 * - First name (`fn`), Last name (`ln`), City (`ct`): NFD strip diacritics, lowercase, remove spaces & symbols.
 * Raw PII is NEVER included in `user_data` stored inside `capi_events`.
 */
export type CapiStageMapping = Partial<
  Record<
    | "new"
    | "contacted"
    | "qualified"
    | "visit_scheduled"
    | "visited"
    | "negotiation"
    | "booked"
    | "lost",
    string
  >
>;

export const DEFAULT_CAPI_STAGE_MAPPING: Record<string, string> = {
  qualified: "Lead_Qualified",
  visited: "SiteVisitCompleted",
  booked: "Purchase",
};

function sha256Hex(normalized: string): string {
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function normalizeAndHashEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  return sha256Hex(clean);
}

export function normalizeAndHashPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < 8) return null;
  return sha256Hex(digits);
}

export function normalizeAndHashAlphaToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const normalized = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (!normalized) return null;
  return sha256Hex(normalized);
}

export function splitFirstLastName(fullName: string): {
  firstName: string | null;
  lastName: string | null;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: null, lastName: null };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: null };
  return {
    firstName: parts[0]!,
    lastName: parts.slice(1).join(" "),
  };
}

export function resolveCapiEventForStage(
  stage: string,
  mapping: Record<string, string> = DEFAULT_CAPI_STAGE_MAPPING,
): string | null {
  const mapped = mapping[stage];
  return typeof mapped === "string" && mapped.trim().length > 0
    ? mapped.trim()
    : null;
}

export interface BuildCapiPayloadInput {
  eventName: string;
  eventId?: string;
  eventTimeSec?: number;
  leadId: string;
  stage: string;
  fullName: string;
  phoneE164: string | null;
  email: string | null;
  city: string | null;
  locality: string | null;
}

export interface SimulatedCapiPayload {
  event_name: string;
  event_time: number;
  event_id: string;
  action_source: "system_generated";
  user_data: {
    em?: string[];
    ph?: string[];
    fn?: string[];
    ln?: string[];
    ct?: string[];
  };
  custom_data: {
    lead_id: string;
    crm_stage: string;
  };
}

export function buildSimulatedCapiPayload(
  input: BuildCapiPayloadInput,
): SimulatedCapiPayload {
  const { firstName, lastName } = splitFirstLastName(input.fullName);
  const em = normalizeAndHashEmail(input.email);
  const ph = normalizeAndHashPhone(input.phoneE164);
  const fn = normalizeAndHashAlphaToken(firstName);
  const ln = normalizeAndHashAlphaToken(lastName);
  const ct = normalizeAndHashAlphaToken(input.city ?? input.locality);

  const userData: SimulatedCapiPayload["user_data"] = {};
  if (em) userData.em = [em];
  if (ph) userData.ph = [ph];
  if (fn) userData.fn = [fn];
  if (ln) userData.ln = [ln];
  if (ct) userData.ct = [ct];

  return {
    event_name: input.eventName,
    event_time: input.eventTimeSec ?? Math.floor(Date.now() / 1000),
    event_id: input.eventId ?? randomUUID(),
    action_source: "system_generated",
    user_data: userData,
    custom_data: {
      lead_id: input.leadId,
      crm_stage: input.stage,
    },
  };
}
