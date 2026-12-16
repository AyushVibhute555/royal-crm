import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { AuthorizationError } from "../../middleware/authz.js";
import { requireSession } from "../../middleware/session.js";
import {
  CRM_IMPORT_FIELDS,
  MAX_CSV_BYTES,
  SAMPLE_IMPORT_CSV,
  type CsvColumnMapping,
} from "./csv.js";
import {
  confirmCsvImportService,
  exportLeadsCsvService,
  previewCsvImportService,
} from "./csv-service.js";
import type { csvExportBodySchema } from "./schemas.js";

function parseMappingField(raw: unknown): CsvColumnMapping | undefined {
  if (typeof raw !== "string" || !raw.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const mapping: CsvColumnMapping = {};
    for (const key of CRM_IMPORT_FIELDS) {
      const val = parsed[key];
      mapping[key] = typeof val === "string" && val.trim() ? val.trim() : null;
    }
    return mapping;
  } catch {
    throw new AuthorizationError("Invalid mapping JSON payload", 400);
  }
}

async function readMultipartCsvInMemory(request: FastifyRequest): Promise<{
  buffer: Buffer;
  filename?: string;
  mimetype?: string;
  overrideMapping?: CsvColumnMapping;
}> {
  if (!request.isMultipart()) {
    throw new AuthorizationError(
      "Expected multipart/form-data CSV upload",
      400,
    );
  }

  let fileBuffer: Buffer | null = null;
  let filename: string | undefined;
  let mimetype: string | undefined;
  let overrideMapping: CsvColumnMapping | undefined;

  for await (const part of request.parts()) {
    if (part.type === "file") {
      if (fileBuffer) {
        throw new AuthorizationError("Only one CSV file may be uploaded", 400);
      }
      filename = part.filename;
      mimetype = part.mimetype;
      fileBuffer = await part.toBuffer();
      if (fileBuffer.byteLength > MAX_CSV_BYTES) {
        throw new AuthorizationError(
          "CSV upload exceeds the 2 MB size limit",
          413,
        );
      }
    } else if (part.fieldname === "mapping") {
      overrideMapping = parseMappingField(part.value);
    }
  }

  if (!fileBuffer) {
    throw new AuthorizationError("CSV file field is required", 400);
  }

  return {
    buffer: fileBuffer,
    filename,
    mimetype,
    overrideMapping,
  };
}

export async function handleDownloadSampleCsv(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  await requireSession(request);
  return reply
    .status(200)
    .header("Content-Type", "text/csv; charset=utf-8")
    .header(
      "Content-Disposition",
      'attachment; filename="royal-infra-leads-sample.csv"',
    )
    .send(SAMPLE_IMPORT_CSV);
}

export async function handlePreviewCsvImport(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  if (session.user.role !== "owner_admin" && session.user.role !== "manager") {
    throw new AuthorizationError(
      "CSV import is restricted to Owners and Managers",
      403,
    );
  }
  const uploaded = await readMultipartCsvInMemory(request);
  const result = await previewCsvImportService(session.user, uploaded);
  return reply.status(200).send(result);
}

export async function handleConfirmCsvImport(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  if (session.user.role !== "owner_admin" && session.user.role !== "manager") {
    throw new AuthorizationError(
      "CSV import is restricted to Owners and Managers",
      403,
    );
  }
  const uploaded = await readMultipartCsvInMemory(request);
  const result = await confirmCsvImportService(
    session.user,
    getClientIp(request),
    uploaded,
  );
  return reply.status(200).send(result);
}

export async function handleExportLeadsCsv(
  request: FastifyRequest<{ Body: z.infer<typeof csvExportBodySchema> }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await exportLeadsCsvService(
    session.user,
    getClientIp(request),
    request.body,
  );
  return reply
    .status(200)
    .header("Content-Type", "text/csv; charset=utf-8")
    .header("Content-Disposition", `attachment; filename="${result.filename}"`)
    .header("X-Export-Row-Count", String(result.rowCount))
    .send(result.csv);
}
