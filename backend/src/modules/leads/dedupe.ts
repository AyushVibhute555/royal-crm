import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import { contacts, leads } from "../../db/schema/index.js";

export interface DuplicateCandidateRow {
  leadId: string;
  contactId: string;
  fullName: string;
  primaryPhoneE164: string | null;
  email: string | null;
  locality: string | null;
  projectId: string | null;
  budgetMinInr: string | null;
  budgetMaxInr: string | null;
  preferredLanguage: string;
  buyerType: string;
  ownerId: string | null;
  stage: string;
  createdAt: Date;
  matchType: "exact_phone" | "exact_email" | "fuzzy_name_locality";
  similarityScore: number;
}

export async function findDuplicateCandidates(params: {
  db: Database;
  orgId: string;
  excludeLeadId?: string;
  fullName: string;
  locality?: string | null;
  phoneE164?: string | null;
  email?: string | null;
  ownerOnlyUserId?: string;
}): Promise<DuplicateCandidateRow[]> {
  const {
    db,
    orgId,
    excludeLeadId,
    fullName,
    locality,
    phoneE164,
    email,
    ownerOnlyUserId,
  } = params;

  const baseFilters = [eq(leads.orgId, orgId)];
  if (excludeLeadId) {
    baseFilters.push(ne(leads.id, excludeLeadId));
  }
  if (ownerOnlyUserId) {
    baseFilters.push(eq(leads.ownerId, ownerOnlyUserId));
  }

  const exactConditions = [];
  if (phoneE164) {
    exactConditions.push(eq(contacts.primaryPhoneE164, phoneE164));
  }
  if (email) {
    exactConditions.push(
      sql`lower(${contacts.email}) = ${email.trim().toLowerCase()}`,
    );
  }

  const results = new Map<string, DuplicateCandidateRow>();

  if (exactConditions.length > 0) {
    const exactRows = await db
      .select({
        leadId: leads.id,
        contactId: contacts.id,
        fullName: leads.fullName,
        primaryPhoneE164: contacts.primaryPhoneE164,
        email: contacts.email,
        locality: leads.locality,
        projectId: leads.projectId,
        budgetMinInr: leads.budgetMinInr,
        budgetMaxInr: leads.budgetMaxInr,
        preferredLanguage: leads.preferredLanguage,
        buyerType: leads.buyerType,
        ownerId: leads.ownerId,
        stage: leads.stage,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .innerJoin(contacts, eq(leads.contactId, contacts.id))
      .where(and(...baseFilters, or(...exactConditions)))
      .orderBy(desc(leads.createdAt))
      .limit(5);

    for (const row of exactRows) {
      const isPhone = Boolean(phoneE164 && row.primaryPhoneE164 === phoneE164);
      results.set(row.leadId, {
        ...row,
        matchType: isPhone ? "exact_phone" : "exact_email",
        similarityScore: 1,
      });
    }
  }

  // Fuzzy pg_trgm name + locality suggestions
  const cleanName = fullName.trim();
  if (cleanName.length >= 3) {
    const cleanLocality = locality?.trim() || null;
    const nameSimilarity = sql<number>`similarity(${leads.fullName}, ${cleanName})`;
    const localitySimilarity = cleanLocality
      ? sql<number>`coalesce(similarity(${leads.locality}, ${cleanLocality}), 0)`
      : sql<number>`CAST(0 AS float8)`;

    const orderClauses = cleanLocality
      ? [desc(nameSimilarity), desc(localitySimilarity)]
      : [desc(nameSimilarity)];

    const fuzzyRows = await db
      .select({
        leadId: leads.id,
        contactId: contacts.id,
        fullName: leads.fullName,
        primaryPhoneE164: contacts.primaryPhoneE164,
        email: contacts.email,
        locality: leads.locality,
        projectId: leads.projectId,
        budgetMinInr: leads.budgetMinInr,
        budgetMaxInr: leads.budgetMaxInr,
        preferredLanguage: leads.preferredLanguage,
        buyerType: leads.buyerType,
        ownerId: leads.ownerId,
        stage: leads.stage,
        createdAt: leads.createdAt,
        simScore: nameSimilarity,
        locScore: localitySimilarity,
      })
      .from(leads)
      .innerJoin(contacts, eq(leads.contactId, contacts.id))
      .where(and(...baseFilters, sql`similarity(${leads.fullName}, ${cleanName}) >= 0.42`))
      .orderBy(...orderClauses)
      .limit(5);

    for (const row of fuzzyRows) {
      if (!results.has(row.leadId)) {
        const combined = Math.min(
          0.99,
          Number(row.simScore) * 0.8 + Number(row.locScore) * 0.2,
        );
        results.set(row.leadId, {
          leadId: row.leadId,
          contactId: row.contactId,
          fullName: row.fullName,
          primaryPhoneE164: row.primaryPhoneE164,
          email: row.email,
          locality: row.locality,
          projectId: row.projectId,
          budgetMinInr: row.budgetMinInr,
          budgetMaxInr: row.budgetMaxInr,
          preferredLanguage: row.preferredLanguage,
          buyerType: row.buyerType,
          ownerId: row.ownerId,
          stage: row.stage,
          createdAt: row.createdAt,
          matchType: "fuzzy_name_locality",
          similarityScore: Number(combined.toFixed(2)),
        });
      }
    }
  }

  return Array.from(results.values());
}
