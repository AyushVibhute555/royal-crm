import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { getEnv } from "../../config/env.js";
import type { Database } from "../../db/client.js";
import {
  capiEvents,
  contactIdentities,
  contacts,
  leads,
  settings,
} from "../../db/schema/index.js";
import {
  buildSimulatedCapiPayload,
  DEFAULT_CAPI_STAGE_MAPPING,
  resolveCapiEventForStage,
} from "./payload-builder.js";

export type DbTxOrClient = Pick<
  Database,
  "select" | "insert" | "update" | "delete"
>;

export const capiAdapter = {
  mode() {
    const env = getEnv();
    if (env.META_CAPI_MODE === "live") {
      throw new Error(
        "META_CAPI_MODE=live is refused in M4b; only simulated CAPI logging is active.",
      );
    }
    return "simulated" as const;
  },
};

export async function getOrgCapiStageMapping(
  db: DbTxOrClient,
  orgId: string,
): Promise<Record<string, string>> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(
      and(eq(settings.orgId, orgId), eq(settings.key, "capi_stage_mapping")),
    )
    .limit(1);

  if (row?.value && typeof row.value === "object" && row.value !== null) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(row.value as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) {
        out[k] = v.trim();
      }
    }
    if (Object.keys(out).length > 0) {
      return out;
    }
  }
  return { ...DEFAULT_CAPI_STAGE_MAPPING };
}

/**
 * Records a simulated Conversions API event row inside the caller's transaction
 * ONLY when:
 * 1. The target stage is configured in `capi_stage_mapping` (default qualified, visited, booked), AND
 * 2. The lead has at least one `meta_lead_id` in `contact_identities`.
 * Deduplicated on `(lead_id, event_name)` so a stage revisit never duplicates CAPI events.
 */
export async function maybeRecordSimulatedCapiEventTx(
  tx: DbTxOrClient,
  params: {
    orgId: string;
    leadId: string;
    stage: string;
  },
) {
  capiAdapter.mode();

  const mapping = await getOrgCapiStageMapping(tx, params.orgId);
  const eventName = resolveCapiEventForStage(params.stage, mapping);
  if (!eventName) {
    return null;
  }

  const [leadRow] = await tx
    .select({
      id: leads.id,
      fullName: leads.fullName,
      locality: leads.locality,
      contactId: leads.contactId,
      phone: contacts.primaryPhoneE164,
      email: contacts.email,
      city: contacts.city,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .where(and(eq(leads.id, params.leadId), eq(leads.orgId, params.orgId)))
    .limit(1);

  if (!leadRow) {
    return null;
  }

  // Requirement: Leads without a meta_lead_id never produce CAPI events.
  const [metaIdentity] = await tx
    .select({ metaLeadId: contactIdentities.metaLeadId })
    .from(contactIdentities)
    .where(
      and(
        eq(contactIdentities.orgId, params.orgId),
        eq(contactIdentities.contactId, leadRow.contactId),
        isNotNull(contactIdentities.metaLeadId),
      ),
    )
    .limit(1);

  if (!metaIdentity?.metaLeadId) {
    return null;
  }

  const eventId = randomUUID();
  const payload = buildSimulatedCapiPayload({
    eventName,
    eventId,
    leadId: leadRow.id,
    stage: params.stage,
    fullName: leadRow.fullName,
    phoneE164: leadRow.phone,
    email: leadRow.email,
    city: leadRow.city,
    locality: leadRow.locality,
  });

  await tx
    .insert(capiEvents)
    .values({
      orgId: params.orgId,
      leadId: leadRow.id,
      eventId,
      eventName,
      stage: params.stage,
      payload,
      mode: "simulated",
      status: "simulated",
    })
    .onConflictDoNothing();

  return { eventId, eventName };
}
