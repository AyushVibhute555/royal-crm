import { maskEmail, maskPhone } from "../leads/masking.js";

const PHONE_KEY_RE = /(phone|mobile|tel|whatsapp|contact_number)/i;
const EMAIL_KEY_RE = /(email|mail)/i;
const INLINE_EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const INLINE_PHONE_RE = /(?:\+91[\s-]?)?[6-9]\d{9}|\+\d{8,15}/g;

function maskStringValue(key: string | null, value: string): string {
  if (key && EMAIL_KEY_RE.test(key)) {
    return maskEmail(value) ?? "***";
  }
  if (key && PHONE_KEY_RE.test(key)) {
    return maskPhone(value) ?? "***";
  }
  return value
    .replace(INLINE_EMAIL_RE, (m) => maskEmail(m) ?? "***")
    .replace(INLINE_PHONE_RE, (m) => maskPhone(m) ?? "***");
}

/**
 * Recursively masks personal phone numbers and email addresses in webhook payloads
 * before returning rows from GET /api/integrations/events.
 */
export function maskWebhookPayload(
  input: unknown,
  currentKey: string | null = null,
): Record<string, unknown> {
  const walk = (val: unknown, key: string | null): unknown => {
    if (val === null || val === undefined) return val;
    if (typeof val === "string") {
      return maskStringValue(key, val);
    }
    if (Array.isArray(val)) {
      return val.map((item) => walk(item, key));
    }
    if (typeof val === "object") {
      const obj = val as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      // Handle Meta field_data format { name: "phone_number", values: ["+9198..."] }
      const fieldNameHint =
        typeof obj.name === "string" ? obj.name : key;
      for (const [k, v] of Object.entries(obj)) {
        out[k] = walk(v, k === "values" ? fieldNameHint : k);
      }
      return out;
    }
    return val;
  };

  const result = walk(input, currentKey);
  if (result && typeof result === "object" && !Array.isArray(result)) {
    return result as Record<string, unknown>;
  }
  return { value: result };
}
