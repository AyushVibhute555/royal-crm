import { randomUUID } from "node:crypto";
import { and, eq, lte, sql } from "drizzle-orm";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import { messages } from "../../db/schema/index.js";
import type {
  ChannelIntegrationMode,
  InboxChannel,
  InboxChannelAdapter,
  OutboundChannelSendInput,
  OutboundChannelSendResult,
} from "./types.js";

const DELIVERED_DELAY_MS = 2_000;
const READ_DELAY_MS = 5_000;

export function createSimulatedChannelAdapter(
  channel: InboxChannel,
): InboxChannelAdapter {
  return {
    channel,
    mode(): ChannelIntegrationMode {
      const env = getEnv();
      if (channel === "whatsapp" && env.WHATSAPP_MODE === "live") {
        throw new Error(
          "WHATSAPP_MODE=live is refused in M5a (live WhatsApp Cloud API arrives in M5b).",
        );
      }
      return "simulated";
    },
    async send(
      input: OutboundChannelSendInput,
    ): Promise<OutboundChannelSendResult> {
      const mode = this.mode();
      if (mode === "live" && input.isDemoSeed) {
        throw new Error(
          "Synthetic demo contacts (is_demo_seed=true) must never receive live messages.",
        );
      }
      const prefix =
        channel === "whatsapp" ? "sim-wa" : channel === "instagram" ? "sim-ig" : "sim-ms";
      return {
        mode: "simulated",
        providerMessageId: `${prefix}-${randomUUID()}`,
        status: "sent",
        sentAt: new Date(),
      };
    },
  };
}

/**
 * Lazily progresses simulated outbound message delivery states (`sent -> delivered -> read`)
 * using idempotent conditional UPDATEs without depending on the M6 scheduler.
 */
export async function progressSimulatedStatuses(
  orgId: string,
  conversationId: string,
  now: Date = new Date(),
): Promise<void> {
  const env = getEnv();
  if (env.WHATSAPP_MODE === "live") {
    return;
  }
  const db = getDb();
  const deliverCutoff = new Date(now.getTime() - DELIVERED_DELAY_MS);
  const readCutoff = new Date(now.getTime() - READ_DELAY_MS);

  // Only advance simulated messages (`sim-%`) to prevent touching real live webhooks later in M5b.
  await db
    .update(messages)
    .set({
      status: "delivered",
      deliveredAt: sql`COALESCE(${messages.deliveredAt}, ${now.toISOString()}::timestamptz)`,
    })
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.conversationId, conversationId),
        eq(messages.direction, "outbound"),
        eq(messages.status, "sent"),
        sql`${messages.providerMessageId} LIKE 'sim-%'`,
        lte(sql`COALESCE(${messages.sentAt}, ${messages.createdAt})`, deliverCutoff),
      ),
    );

  await db
    .update(messages)
    .set({
      status: "read",
      readAt: sql`COALESCE(${messages.readAt}, ${now.toISOString()}::timestamptz)`,
    })
    .where(
      and(
        eq(messages.orgId, orgId),
        eq(messages.conversationId, conversationId),
        eq(messages.direction, "outbound"),
        eq(messages.status, "delivered"),
        sql`${messages.providerMessageId} LIKE 'sim-%'`,
        lte(
          sql`COALESCE(${messages.deliveredAt}, ${messages.sentAt}, ${messages.createdAt})`,
          readCutoff,
        ),
      ),
    );
}
