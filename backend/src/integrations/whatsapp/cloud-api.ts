import { getEnv, getWhatsAppAllowlist } from "../../config/env.js";
import { normalizePhoneE164 } from "../../modules/leads/phone.js";

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

let customFetchForTests: FetchLike | null = null;

export function setWhatsappCloudFetchForTests(fn: FetchLike | null): void {
  customFetchForTests = fn;
}

export function normalizeAllowlistToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\+?\d[\d\s-]{6,18}$/.test(trimmed)) {
    const e164 = normalizePhoneE164(trimmed);
    if (e164) return e164.replace(/^\+/, "");
    return trimmed.replace(/\D/g, "");
  }
  return trimmed.toLowerCase();
}

export function isRecipientAllowlisted(
  recipient: {
    phoneE164?: string | null;
    waId?: string | null;
    bsuid?: string | null;
  },
  allowlist: readonly string[] = getWhatsAppAllowlist(),
): boolean {
  const normalizedAllow = new Set(
    allowlist.map(normalizeAllowlistToken).filter(Boolean),
  );
  if (normalizedAllow.size === 0) {
    return false;
  }

  const candidates = [
    recipient.phoneE164 ? normalizeAllowlistToken(recipient.phoneE164) : "",
    recipient.waId ? normalizeAllowlistToken(recipient.waId) : "",
    recipient.bsuid ? recipient.bsuid.trim().toLowerCase() : "",
  ].filter(Boolean);

  return candidates.some((c) => normalizedAllow.has(c));
}

export function redactWhatsappSecrets(raw: string): string {
  const env = getEnv();
  let clean = raw;
  for (const secret of [
    env.WHATSAPP_ACCESS_TOKEN,
    env.WHATSAPP_VERIFY_TOKEN,
    env.META_APP_SECRET,
  ]) {
    if (secret && secret.length >= 6) {
      clean = clean.split(secret).join("[REDACTED]");
    }
  }
  return clean.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").slice(0, 400);
}

export interface BuildWhatsappGraphPayloadInput {
  recipientPhoneE164: string | null;
  recipientWaId: string | null;
  recipientBsuid: string | null;
  kind: "text" | "template";
  body: string;
  templateName?: string | null;
  language?: string | null;
}

function mapWhatsappTemplateLangCode(language: string | null | undefined): string {
  if (language === "kn") return "kn";
  if (language === "hi") return "hi";
  return "en_US";
}

export function buildWhatsappGraphPayload(
  input: BuildWhatsappGraphPayloadInput,
): Record<string, unknown> {
  const phoneDigits = input.recipientWaId
    ? normalizeAllowlistToken(input.recipientWaId)
    : input.recipientPhoneE164
      ? normalizeAllowlistToken(input.recipientPhoneE164)
      : null;

  const targetFields: Record<string, unknown> = phoneDigits
    ? { to: phoneDigits }
    : input.recipientBsuid
      ? { recipient: input.recipientBsuid.trim() }
      : {};

  if (!targetFields.to && !targetFields.recipient) {
    throw new Error("Recipient has neither a WhatsApp phone number nor a BSUID.");
  }

  if (input.kind === "text") {
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...targetFields,
      type: "text",
      text: {
        preview_url: true,
        body: input.body,
      },
    };
  }

  const tplName = input.templateName?.trim() || "hello_world";
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...targetFields,
    type: "template",
    template: {
      name: tplName,
      language: { code: mapWhatsappTemplateLangCode(input.language) },
    },
  };
}

export async function sendViaWhatsappCloudApi(params: {
  payload: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<
  | { ok: true; wamid: string; sentAt: Date }
  | { ok: false; errorCode: string; errorMessage: string; sentAt: Date }
> {
  const env = getEnv();
  if (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN) {
    return {
      ok: false,
      errorCode: "WHATSAPP_CREDENTIALS_MISSING",
      errorMessage: "WhatsApp Cloud API credentials are not configured.",
      sentAt: new Date(),
    };
  }

  const url = `https://graph.facebook.com/${env.META_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const fetchImpl = customFetchForTests ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 10_000);

  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params.payload),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { code?: number | string; message?: string; error_subcode?: number };
    };

    if (!res.ok) {
      const code =
        json.error?.code !== undefined
          ? `META_${json.error.code}`
          : `HTTP_${res.status}`;
      const msg = redactWhatsappSecrets(
        json.error?.message ?? `WhatsApp Cloud API returned HTTP ${res.status}`,
      );
      return { ok: false, errorCode: code, errorMessage: msg, sentAt: new Date() };
    }

    const wamid = json.messages?.[0]?.id;
    if (!wamid) {
      return {
        ok: false,
        errorCode: "META_NO_WAMID",
        errorMessage: "WhatsApp Graph API succeeded without returning messages[0].id",
        sentAt: new Date(),
      };
    }

    return { ok: true, wamid, sentAt: new Date() };
  } catch (err) {
    return {
      ok: false,
      errorCode: "WHATSAPP_NETWORK_ERROR",
      errorMessage: redactWhatsappSecrets(
        err instanceof Error ? err.message : "Network error calling WhatsApp Cloud API",
      ),
      sentAt: new Date(),
    };
  } finally {
    clearTimeout(timer);
  }
}
