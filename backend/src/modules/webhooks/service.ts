import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getEnv } from "../../config/env.js";
import { getDb } from "../../db/client.js";
import {
  integrationEvents,
  integrationStatus,
  organizations,
} from "../../db/schema/index.js";
import {
  linkedinLeadsAdapter,
} from "../../integrations/linkedin/index.js";
import {
  extractMetaLeadgenItems,
  metaLeadsAdapter,
} from "../../integrations/meta-leads/index.js";
import {
  extractWhatsappEventKey,
  processWhatsappCloudWebhook,
  redactWhatsappSecrets,
} from "../../integrations/whatsapp/index.js";

export type WebhookProviderKey =
  | "meta_leads"
  | "linkedin_leads"
  | "whatsapp_cloud";

function mapEventProviderToStatusProvider(provider: WebhookProviderKey): string {
  if (provider === "meta_leads") return "meta_lead_ads";
  if (provider === "linkedin_leads") return "linkedin_lead_gen";
  return "whatsapp_cloud";
}

export function sanitizeWebhookError(err: unknown): string {
  const env = getEnv();
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown webhook error");
  let sanitized = redactWhatsappSecrets(raw);
  for (const secret of [
    env.META_APP_SECRET,
    env.META_LEADS_VERIFY_TOKEN,
    env.WHATSAPP_VERIFY_TOKEN,
    env.LINKEDIN_SIMULATED_SECRET,
    env.PUBLIC_FORM_SECRET,
    env.BETTER_AUTH_SECRET,
  ]) {
    if (secret && secret.length >= 6) {
      sanitized = sanitized.split(secret).join("[REDACTED]");
    }
  }
  return sanitized.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[REDACTED_URI]").slice(0, 500);
}

export async function resolveWebhookOrgId(): Promise<string> {
  const db = getDb();
  const [org] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .limit(1);
  if (!org) {
    throw new Error("No organization configured to receive webhook events");
  }
  return org.id;
}

export function extractEventKey(
  provider: WebhookProviderKey,
  rawBody: Buffer,
  parsedPayload: unknown,
): string {
  try {
    if (provider === "meta_leads") {
      const items = extractMetaLeadgenItems(parsedPayload);
      if (items[0]?.leadgen_id) {
        return items[0].leadgen_id;
      }
    } else if (provider === "whatsapp_cloud") {
      return extractWhatsappEventKey(rawBody, parsedPayload);
    } else {
      return linkedinLeadsAdapter.extractEventKey(parsedPayload);
    }
  } catch {
    // Fallback deterministic key for verified malformed/unprocessable payloads
  }
  return `invalid-${createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;
}

export async function runWebhookAdapterForProvider(
  orgId: string,
  provider: WebhookProviderKey,
  payload: unknown,
) {
  if (provider === "meta_leads") {
    return metaLeadsAdapter.processEvent(orgId, payload);
  }
  if (provider === "whatsapp_cloud") {
    return processWhatsappCloudWebhook(orgId, payload);
  }
  return linkedinLeadsAdapter.processEvent(orgId, payload);
}

export async function ingestSignedWebhookEvent(params: {
  provider: WebhookProviderKey;
  rawBody: Buffer;
}): Promise<{
  status: "processed" | "duplicate" | "failed";
  eventId: string;
}> {
  const db = getDb();
  const orgId = await resolveWebhookOrgId();

  let parsedPayload: Record<string, unknown>;
  let jsonError: string | null = null;
  try {
    const val: unknown = JSON.parse(params.rawBody.toString("utf8"));
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      jsonError = "Webhook JSON body must be an object";
      parsedPayload = { invalidPayloadType: typeof val };
    } else {
      parsedPayload = val as Record<string, unknown>;
    }
  } catch {
    jsonError = "Malformed JSON body after valid webhook signature";
    parsedPayload = { parseError: true };
  }

  const eventKey = extractEventKey(params.provider, params.rawBody, parsedPayload);
  const now = new Date();

  const [inserted] = await db
    .insert(integrationEvents)
    .values({
      orgId,
      provider: params.provider,
      eventKey,
      payload: parsedPayload,
      status: "received",
      receivedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: integrationEvents.id });

  if (!inserted) {
    const [existing] = await db
      .select({ id: integrationEvents.id, status: integrationEvents.status })
      .from(integrationEvents)
      .where(
        and(
          eq(integrationEvents.provider, params.provider),
          eq(integrationEvents.eventKey, eventKey),
        ),
      )
      .limit(1);

    await db
      .update(integrationStatus)
      .set({ lastEventAt: now, updatedAt: now })
      .where(
        and(
          eq(integrationStatus.orgId, orgId),
          eq(
            integrationStatus.provider,
            mapEventProviderToStatusProvider(params.provider),
          ),
        ),
      );

    return {
      status: "duplicate",
      eventId: existing?.id ?? "",
    };
  }

  const eventId = inserted.id;

  try {
    if (jsonError) {
      throw new Error(jsonError);
    }
    await runWebhookAdapterForProvider(orgId, params.provider, parsedPayload);

    await db
      .update(integrationEvents)
      .set({
        status: "processed",
        error: null,
        processedAt: new Date(),
      })
      .where(eq(integrationEvents.id, eventId));

    await db
      .update(integrationStatus)
      .set({
        lastEventAt: now,
        lastError: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(integrationStatus.orgId, orgId),
          eq(
            integrationStatus.provider,
            mapEventProviderToStatusProvider(params.provider),
          ),
        ),
      );

    return { status: "processed", eventId };
  } catch (err) {
    const cleanErr = sanitizeWebhookError(err);
    await db
      .update(integrationEvents)
      .set({
        status: "failed",
        error: cleanErr,
        processedAt: new Date(),
      })
      .where(eq(integrationEvents.id, eventId));

    await db
      .update(integrationStatus)
      .set({
        lastEventAt: now,
        lastError: cleanErr,
        updatedAt: now,
      })
      .where(
        and(
          eq(integrationStatus.orgId, orgId),
          eq(
            integrationStatus.provider,
            mapEventProviderToStatusProvider(params.provider),
          ),
        ),
      );

    return { status: "failed", eventId };
  }
}

export async function replayIntegrationEventById(
  orgId: string,
  eventId: string,
) {
  const db = getDb();
  const [ev] = await db
    .select()
    .from(integrationEvents)
    .where(
      and(eq(integrationEvents.id, eventId), eq(integrationEvents.orgId, orgId)),
    )
    .limit(1);

  if (!ev) {
    return null;
  }

  // Idempotent: replaying an already-processed event creates no duplicate lead.
  if (ev.status === "processed") {
    const [updated] = await db
      .update(integrationEvents)
      .set({
        replayCount: sql`${integrationEvents.replayCount} + 1`,
      })
      .where(eq(integrationEvents.id, ev.id))
      .returning();
    return {
      event: updated!,
      reprocessed: false,
      note: "Already processed; idempotent check skipped lead creation.",
    };
  }

  const provider = ev.provider as WebhookProviderKey;
  if (
    provider !== "meta_leads" &&
    provider !== "linkedin_leads" &&
    provider !== "whatsapp_cloud"
  ) {
    throw new Error(`Unsupported webhook provider for replay: ${ev.provider}`);
  }

  try {
    await runWebhookAdapterForProvider(orgId, provider, ev.payload);
    const [updated] = await db
      .update(integrationEvents)
      .set({
        status: "processed",
        error: null,
        processedAt: new Date(),
        replayCount: sql`${integrationEvents.replayCount} + 1`,
      })
      .where(eq(integrationEvents.id, ev.id))
      .returning();
    return {
      event: updated!,
      reprocessed: true,
      note: "Event replayed and processed successfully.",
    };
  } catch (err) {
    const cleanErr = sanitizeWebhookError(err);
    const [updated] = await db
      .update(integrationEvents)
      .set({
        status: "failed",
        error: cleanErr,
        processedAt: new Date(),
        replayCount: sql`${integrationEvents.replayCount} + 1`,
      })
      .where(eq(integrationEvents.id, ev.id))
      .returning();
    return {
      event: updated!,
      reprocessed: false,
      note: cleanErr,
    };
  }
}
