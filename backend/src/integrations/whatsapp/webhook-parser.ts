import { createHash } from "node:crypto";
import { z } from "zod";

const waContactSchema = z
  .object({
    wa_id: z.string().trim().optional(),
    user_id: z.string().trim().optional(),
    parent_user_id: z.string().trim().optional(),
    profile: z
      .object({
        name: z.string().trim().optional(),
        username: z.string().trim().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const waMessageSchema = z
  .object({
    id: z.string().trim().min(1),
    from: z.string().trim().optional(),
    from_user_id: z.string().trim().optional(),
    timestamp: z.union([z.string(), z.number()]).optional(),
    type: z.string().trim().default("text"),
    text: z.object({ body: z.string() }).passthrough().optional(),
    button: z.object({ text: z.string() }).passthrough().optional(),
    interactive: z
      .object({
        button_reply: z.object({ title: z.string() }).passthrough().optional(),
        list_reply: z.object({ title: z.string() }).passthrough().optional(),
      })
      .passthrough()
      .optional(),
    referral: z
      .object({
        source_id: z.string().optional(),
        source_type: z.string().optional(),
        source_url: z.string().optional(),
        headline: z.string().optional(),
        ctwa_clid: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const waStatusSchema = z
  .object({
    id: z.string().trim().min(1),
    status: z.enum(["sent", "delivered", "read", "failed", "deleted"]).or(z.string()),
    timestamp: z.union([z.string(), z.number()]).optional(),
    recipient_id: z.string().trim().optional(),
    recipient_user_id: z.string().trim().optional(),
    errors: z
      .array(
        z
          .object({
            code: z.union([z.number(), z.string()]).optional(),
            title: z.string().optional(),
            message: z.string().optional(),
            error_data: z.object({ details: z.string().optional() }).passthrough().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

const waEnvelopeSchema = z
  .object({
    object: z.string().optional(),
    entry: z
      .array(
        z
          .object({
            id: z.string().optional(),
            changes: z
              .array(
                z
                  .object({
                    field: z.string(),
                    value: z
                      .object({
                        contacts: z.array(waContactSchema).optional(),
                        messages: z.array(waMessageSchema).optional(),
                        statuses: z.array(waStatusSchema).optional(),
                      })
                      .passthrough(),
                  })
                  .passthrough(),
              )
              .min(1),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();

export interface ParsedWhatsappInboundMessage {
  wamid: string;
  waId: string | null;
  bsuid: string | null;
  displayName: string;
  username: string | null;
  body: string;
  messageType: string;
  sentAt: Date;
  referral: {
    sourceId?: string;
    ctwaClid?: string;
    headline?: string;
    sourceUrl?: string;
  } | null;
}

export interface ParsedWhatsappStatusUpdate {
  wamid: string;
  status: "sent" | "delivered" | "read" | "failed";
  recipientWaId: string | null;
  recipientBsuid: string | null;
  timestamp: Date;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface ParsedWhatsappWebhookBatch {
  inboundMessages: ParsedWhatsappInboundMessage[];
  statusUpdates: ParsedWhatsappStatusUpdate[];
}

function parseUnixTimestamp(raw: string | number | undefined): Date {
  if (raw === undefined) return new Date();
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return new Date();
  return new Date(num > 10_000_000_000 ? num : num * 1000);
}

function extractMessageText(m: z.infer<typeof waMessageSchema>): string {
  if (m.text?.body?.trim()) return m.text.body.trim();
  if (m.button?.text?.trim()) return m.button.text.trim();
  if (m.interactive?.button_reply?.title?.trim()) {
    return m.interactive.button_reply.title.trim();
  }
  if (m.interactive?.list_reply?.title?.trim()) {
    return m.interactive.list_reply.title.trim();
  }
  return `[${m.type || "media"} message received]`;
}

export function extractWhatsappEventKey(
  rawBody: Buffer,
  parsedPayload: unknown,
): string {
  const parsed = waEnvelopeSchema.safeParse(parsedPayload);
  if (parsed.success) {
    for (const entry of parsed.data.entry) {
      for (const ch of entry.changes) {
        const msg = ch.value.messages?.[0];
        if (msg?.id) return msg.id;
        const st = ch.value.statuses?.[0];
        if (st?.id) {
          return `status:${st.id}:${st.status}:${st.timestamp ?? "0"}`;
        }
      }
    }
  }
  return `wa-${createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;
}

export function parseWhatsappWebhookPayload(
  payload: unknown,
): ParsedWhatsappWebhookBatch {
  const parsed = waEnvelopeSchema.parse(payload);
  const inboundMessages: ParsedWhatsappInboundMessage[] = [];
  const statusUpdates: ParsedWhatsappStatusUpdate[] = [];

  for (const entry of parsed.entry) {
    for (const change of entry.changes) {
      if (change.field !== "messages") continue;
      const contacts = change.value.contacts ?? [];

      for (const msg of change.value.messages ?? []) {
        const contactMatch = contacts.find(
          (c) =>
            (msg.from && c.wa_id === msg.from) ||
            (msg.from_user_id && c.user_id === msg.from_user_id),
        ) ?? contacts[0];

        const waId = msg.from || contactMatch?.wa_id || null;
        const bsuid = msg.from_user_id || contactMatch?.user_id || null;
        const username = contactMatch?.profile?.username || null;
        const displayName =
          contactMatch?.profile?.name ||
          (username ? `@${username}` : null) ||
          (waId ? `WhatsApp +${waId.replace(/^\+/, "")}` : "WhatsApp User (BSUID)");

        inboundMessages.push({
          wamid: msg.id,
          waId,
          bsuid,
          displayName,
          username,
          body: extractMessageText(msg),
          messageType: msg.type,
          sentAt: parseUnixTimestamp(msg.timestamp),
          referral: msg.referral
            ? {
                sourceId: msg.referral.source_id,
                ctwaClid: msg.referral.ctwa_clid,
                headline: msg.referral.headline,
                sourceUrl: msg.referral.source_url,
              }
            : null,
        });
      }

      for (const st of change.value.statuses ?? []) {
        if (
          st.status !== "sent" &&
          st.status !== "delivered" &&
          st.status !== "read" &&
          st.status !== "failed"
        ) {
          continue;
        }
        const firstErr = st.errors?.[0];
        statusUpdates.push({
          wamid: st.id,
          status: st.status,
          recipientWaId: st.recipient_id ?? null,
          recipientBsuid: st.recipient_user_id ?? null,
          timestamp: parseUnixTimestamp(st.timestamp),
          errorCode:
            firstErr?.code !== undefined ? String(firstErr.code) : null,
          errorMessage:
            firstErr?.error_data?.details ??
            firstErr?.message ??
            firstErr?.title ??
            null,
        });
      }
    }
  }

  return { inboundMessages, statusUpdates };
}
