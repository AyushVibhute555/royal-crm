import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { contacts, leads } from "@/server/db/schema";
import { getApiAuthUser, jsonAuthError } from "@/server/authz/api";
import {
  AuthorizationError,
  getLeadOwnerFilter,
} from "@/server/authz/permissions";
import { serializeLeadForRole } from "@/server/authz/serialize";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export async function GET(request: NextRequest) {
  try {
    const user = await getApiAuthUser();
    if (!user) {
      throw new AuthorizationError("Authentication required", 401);
    }

    const ownerFilter = getLeadOwnerFilter(user);
    if (ownerFilter.mode === "forbidden") {
      throw new AuthorizationError(
        "Individual lead records are restricted for this role",
        403,
      );
    }

    const parsed = querySchema.safeParse({
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    });
    const limit = parsed.success ? parsed.data.limit : 10;

    const db = getDb();
    const conditions = [];
    if (user.orgId) {
      conditions.push(eq(leads.orgId, user.orgId));
    }
    if (ownerFilter.mode === "owner_only" && ownerFilter.ownerId) {
      conditions.push(eq(leads.ownerId, ownerFilter.ownerId));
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
      .limit(limit);

    const serialized = rows.map((row) =>
      serializeLeadForRole(
        {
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
        },
        user.role,
      ),
    );

    return NextResponse.json({
      role: user.role,
      scope: ownerFilter.mode,
      items: serialized,
    });
  } catch (error) {
    return jsonAuthError(error);
  }
}
