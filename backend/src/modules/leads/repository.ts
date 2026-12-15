import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { contacts, leads } from "../../db/schema/index.js";
import type { RawLeadRecord } from "./serializers.js";

export async function findLeadsForScope(params: {
  orgId: string | null;
  ownerId?: string;
  limit: number;
}): Promise<RawLeadRecord[]> {
  const db = getDb();
  const conditions = [];
  if (params.orgId) {
    conditions.push(eq(leads.orgId, params.orgId));
  }
  if (params.ownerId) {
    conditions.push(eq(leads.ownerId, params.ownerId));
  }

  const rows = await db
    .select({
      id: leads.id,
      fullName: leads.fullName,
      stage: leads.stage,
      status: leads.status,
      source: leads.source,
      locality: leads.locality,
      preferredLanguage: leads.preferredLanguage,
      buyerType: leads.buyerType,
      score: leads.score,
      scoreBand: leads.scoreBand,
      ownerId: leads.ownerId,
      projectId: leads.projectId,
      createdAt: leads.createdAt,
      contactId: contacts.id,
      contactFullName: contacts.fullName,
      primaryPhoneE164: contacts.primaryPhoneE164,
      email: contacts.email,
      city: contacts.city,
      contactLocality: contacts.locality,
      contactLang: contacts.preferredLanguage,
    })
    .from(leads)
    .innerJoin(contacts, eq(leads.contactId, contacts.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(leads.createdAt))
    .limit(params.limit);

  return rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    stage: row.stage,
    status: row.status,
    source: row.source,
    locality: row.locality,
    preferredLanguage: row.preferredLanguage,
    buyerType: row.buyerType,
    score: row.score,
    scoreBand: row.scoreBand,
    ownerId: row.ownerId,
    projectId: row.projectId,
    createdAt: row.createdAt,
    contact: {
      id: row.contactId,
      fullName: row.contactFullName,
      primaryPhoneE164: row.primaryPhoneE164,
      email: row.email,
      city: row.city,
      locality: row.contactLocality,
      preferredLanguage: row.contactLang,
    },
  }));
}
