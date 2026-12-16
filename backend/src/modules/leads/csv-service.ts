import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  consentRecords,
  contactIdentities,
  contacts,
  leadEvents,
  leads,
  projects,
} from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";
import {
  type CsvColumnMapping,
  classifyCsvRows,
  parseCsvBuffer,
  stringifyCsvRows,
  suggestColumnMapping,
} from "./csv.js";
import { findLeadsPaginated } from "./repository.js";
import { computeRuleBasedLeadScore } from "./scoring.js";
import { serializeLeadForRole } from "./serializers.js";

function assertCanImportCsv(user: AuthUserContext): string {
  if (user.role !== "owner_admin" && user.role !== "manager") {
    throw new AuthorizationError(
      "CSV import is restricted to Owners and Managers",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

function assertCanExportCsv(user: AuthUserContext): string {
  if (user.role !== "owner_admin") {
    throw new AuthorizationError(
      "CSV export is restricted to Owner / Admin",
      403,
    );
  }
  if (!user.orgId) {
    throw new AuthorizationError("Organization context missing", 403);
  }
  return user.orgId;
}

async function loadDedupeAndProjectContext(orgId: string) {
  const db = getDb();
  const [phoneRows, emailRows, projectRows] = await Promise.all([
    db
      .select({ phone: contacts.primaryPhoneE164 })
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), isNotNull(contacts.primaryPhoneE164))),
    db
      .select({ email: contacts.email })
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), isNotNull(contacts.email))),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.orgId, orgId)),
  ]);

  const existingPhones = new Set<string>();
  for (const r of phoneRows) {
    if (r.phone) existingPhones.add(r.phone);
  }

  const existingEmails = new Set<string>();
  for (const r of emailRows) {
    if (r.email) existingEmails.add(r.email.toLowerCase());
  }

  const projectsByName = new Map<string, { id: string; name: string }>();
  for (const p of projectRows) {
    projectsByName.set(p.name.toLowerCase(), p);
  }

  return { existingPhones, existingEmails, projectsByName };
}

export async function previewCsvImportService(
  user: AuthUserContext,
  input: {
    buffer: Buffer;
    filename?: string;
    mimetype?: string;
    overrideMapping?: CsvColumnMapping;
  },
) {
  const orgId = assertCanImportCsv(user);

  let parsed;
  try {
    parsed = parseCsvBuffer(input);
  } catch (err) {
    throw new AuthorizationError(
      err instanceof Error ? err.message : "Invalid CSV file",
      400,
    );
  }

  const mapping =
    input.overrideMapping && Object.keys(input.overrideMapping).length > 0
      ? input.overrideMapping
      : suggestColumnMapping(parsed.headers);

  const { existingPhones, existingEmails, projectsByName } =
    await loadDedupeAndProjectContext(orgId);

  const classified = classifyCsvRows({
    records: parsed.records,
    mapping,
    existingPhones,
    existingEmails,
    projectsByName,
  });

  const newCount = classified.filter((r) => r.status === "new").length;
  const duplicateCount = classified.filter((r) => r.status === "duplicate").length;
  const invalidCount = classified.filter((r) => r.status === "invalid").length;

  return {
    totalRows: classified.length,
    delimiter: parsed.delimiter,
    headers: parsed.headers,
    mapping,
    summary: { newCount, duplicateCount, invalidCount },
    rows: classified.slice(0, 100),
  };
}

export async function confirmCsvImportService(
  user: AuthUserContext,
  ipAddress: string | null,
  input: {
    buffer: Buffer;
    filename?: string;
    mimetype?: string;
    overrideMapping?: CsvColumnMapping;
  },
) {
  const orgId = assertCanImportCsv(user);

  let parsed;
  try {
    parsed = parseCsvBuffer(input);
  } catch (err) {
    throw new AuthorizationError(
      err instanceof Error ? err.message : "Invalid CSV file",
      400,
    );
  }

  const mapping =
    input.overrideMapping && Object.keys(input.overrideMapping).length > 0
      ? input.overrideMapping
      : suggestColumnMapping(parsed.headers);

  const { existingPhones, existingEmails, projectsByName } =
    await loadDedupeAndProjectContext(orgId);

  const classified = classifyCsvRows({
    records: parsed.records,
    mapping,
    existingPhones,
    existingEmails,
    projectsByName,
  });

  const validRows = classified.filter((r) => r.status === "new");
  const problemRows = classified.filter((r) => r.status !== "new");
  const duplicateCount = problemRows.filter(
    (r) => r.status === "duplicate",
  ).length;
  const invalidCount = problemRows.filter((r) => r.status === "invalid").length;

  const db = getDb();
  const now = new Date();

  if (validRows.length > 0) {
    await db.transaction(async (tx) => {
      for (const row of validRows) {
        const [contact] = await tx
          .insert(contacts)
          .values({
            orgId,
            fullName: row.fullName,
            primaryPhoneE164: row.phoneE164,
            email: row.email,
            locality: row.locality,
            preferredLanguage: row.preferredLanguage,
            isDemoSeed: false,
          })
          .returning({ id: contacts.id });

        if (row.phoneE164) {
          await tx.insert(contactIdentities).values({
            orgId,
            contactId: contact!.id,
            phoneE164: row.phoneE164,
          });
        }

        const scored = computeRuleBasedLeadScore({
          budgetMinInr: row.budgetMinInr,
          budgetMaxInr: row.budgetMaxInr,
          source: "import",
          stage: "new",
          tags: row.tags,
          notesText: row.note,
          createdAt: now,
          buyerType: row.buyerType,
        });

        const [lead] = await tx
          .insert(leads)
          .values({
            orgId,
            contactId: contact!.id,
            projectId: row.projectId,
            ownerId: user.id,
            fullName: row.fullName,
            budgetMinInr:
              row.budgetMinInr !== null ? String(row.budgetMinInr) : null,
            budgetMaxInr:
              row.budgetMaxInr !== null ? String(row.budgetMaxInr) : null,
            preferredLanguage: row.preferredLanguage,
            locality: row.locality,
            buyerType: row.buyerType,
            stage: "new",
            status: "active",
            source: "import",
            tags: row.tags,
            score: scored.score,
            scoreBand: scored.band,
            scoreReasons: scored.reasons,
            isDemoSeed: false,
          })
          .returning({ id: leads.id });

        await tx.insert(consentRecords).values({
          orgId,
          contactId: contact!.id,
          leadId: lead!.id,
          source: "import",
          channel: "csv_import",
          purpose: "marketing_updates",
          status: "legacy_unverified",
          noticeVersion: "v1.0-2026",
          noticeText:
            "Imported via CSV without verified buyer opt-in (legacy_unverified). Marketing sends restricted.",
        });

        await tx.insert(leadEvents).values({
          orgId,
          leadId: lead!.id,
          actorId: user.id,
          eventType: "created",
          summary: `Imported via CSV (${input.filename ?? "upload.csv"})`,
          metadata: { source: "import", rowNumber: row.rowNumber },
        });

        if (row.note) {
          await tx.insert(leadEvents).values({
            orgId,
            leadId: lead!.id,
            actorId: user.id,
            eventType: "note",
            summary: row.note,
            metadata: { body: row.note },
          });
        }
      }
    });
  }

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "import",
    targetType: "lead_csv",
    ipAddress,
    metadata: {
      filename: input.filename ?? "upload.csv",
      totalRows: classified.length,
      importedCount: validRows.length,
      duplicateCount,
      invalidCount,
    },
  });

  const errorReportCsv =
    problemRows.length > 0
      ? stringifyCsvRows(
          ["Row Number", "Full Name", "Raw Phone", "Email", "Status", "Reason"],
          problemRows.map((r) => [
            r.rowNumber,
            r.fullName,
            r.rawPhone ?? "",
            r.email ?? "",
            r.status,
            r.reason ?? "",
          ]),
        )
      : null;

  return {
    importedCount: validRows.length,
    duplicateCount,
    invalidCount,
    errorReportCsv,
  };
}

export const MAX_EXPORT_ROWS = 5_000;

/**
 * Exports filtered leads as formula-safe CSV for Owner/Admin.
 * Capped explicitly at 5,000 rows per export to prevent bulk PII scraping.
 */
export async function exportLeadsCsvService(
  user: AuthUserContext,
  ipAddress: string | null,
  body: {
    reason: string;
    includeUnmasked: boolean;
    filters: {
      q?: string;
      stage?: string;
      source?: string;
      campaignId?: string;
      projectId?: string;
      ownerId?: string;
      locality?: string;
      tag?: string;
      dateFrom?: string;
      dateTo?: string;
    };
  },
) {
  const orgId = assertCanExportCsv(user);

  const { total, rows } = await findLeadsPaginated({
    orgId,
    page: 1,
    pageSize: MAX_EXPORT_ROWS,
    q: body.filters.q,
    stage: body.filters.stage,
    source: body.filters.source,
    campaignId: body.filters.campaignId,
    projectId: body.filters.projectId,
    ownerId: body.filters.ownerId,
    locality: body.filters.locality,
    tag: body.filters.tag,
    dateFrom: body.filters.dateFrom,
    dateTo: body.filters.dateTo,
    sortBy: "createdAt",
    sortDir: "desc",
  });

  if (total > MAX_EXPORT_ROWS) {
    throw new AuthorizationError(
      `CSV export is capped at ${MAX_EXPORT_ROWS.toLocaleString("en-IN")} rows (${total.toLocaleString("en-IN")} matched). Narrow your filters and try again.`,
      400,
    );
  }

  const serializationRole = body.includeUnmasked ? "owner_admin" : "agent";
  const serialized = rows.map((row) =>
    serializeLeadForRole(row, serializationRole),
  );

  const db = getDb();
  const utmRows =
    serialized.length > 0
      ? await db
          .select({
            id: leads.id,
            utmSource: leads.utmSource,
            utmCampaign: leads.utmCampaign,
            utmContent: leads.utmContent,
          })
          .from(leads)
          .where(
            inArray(
              leads.id,
              serialized.map((s) => s.id),
            ),
          )
      : [];
  const utmByLeadId = new Map(utmRows.map((u) => [u.id, u]));

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "export",
    targetType: "lead_csv",
    reason: body.reason.trim(),
    ipAddress,
    metadata: {
      rowCount: serialized.length,
      includeUnmasked: body.includeUnmasked,
      filters: body.filters,
    },
  });

  const csv = stringifyCsvRows(
    [
      "Lead ID",
      "Full Name",
      "Phone",
      "Email",
      "Stage",
      "Source",
      "Project",
      "Locality",
      "Advisor",
      "Budget Min (INR)",
      "Budget Max (INR)",
      "Score",
      "UTM Source",
      "UTM Campaign",
      "UTM Content",
      "Created At",
    ],
    serialized.map((item) => {
      const utm = utmByLeadId.get(item.id);
      return [
        item.id,
        item.fullName ?? "",
        (body.includeUnmasked ? item.contact.phone : item.contact.maskedPhone) ??
          "",
        (body.includeUnmasked ? item.contact.email : item.contact.maskedEmail) ??
          "",
        item.stage,
        item.source,
        item.projectName ?? "",
        item.locality ?? "",
        item.ownerName ?? "Unassigned",
        item.budgetMinInr ?? "",
        item.budgetMaxInr ?? "",
        `${item.score} (${item.scoreBand})`,
        utm?.utmSource ?? "",
        utm?.utmCampaign ?? "",
        utm?.utmContent ?? "",
        item.createdAt,
      ];
    }),
  );

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `royal-infra-leads-${stamp}.csv`,
    rowCount: serialized.length,
    csv,
  };
}
