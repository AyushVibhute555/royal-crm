import Papa from "papaparse";
import { normalizePhoneE164 } from "./phone.js";

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CSV_ROWS = 5_000;

export const CRM_IMPORT_FIELDS = [
  "fullName",
  "phone",
  "email",
  "locality",
  "projectName",
  "budgetMinInr",
  "budgetMaxInr",
  "preferredLanguage",
  "buyerType",
  "note",
  "tags",
] as const;

export type CrmImportField = (typeof CRM_IMPORT_FIELDS)[number];
export type CsvColumnMapping = Partial<Record<CrmImportField, string | null>>;

export const SAMPLE_IMPORT_CSV = [
  "Full Name,Mobile Number,Email,Locality,Project,Budget Min,Budget Max,Language,Buyer Type,Notes",
  "Kaveri Gowda,9845011223,kaveri.gowda@example.invalid,Devanahalli,Royal Greens,4500000,6500000,kn,end_user,Looking for 1200 sqft corner plot",
  "Arjun Deshpande,+91 98450 22334,arjun.deshpande@example.invalid,Mysuru,Royal Heritage Layout,3500000,5500000,en,investor,Interested in Phase 2 east-facing plot",
  "Priya Nair,9880133445,priya.nair@example.invalid,Gundlupet,Royal Farms,7500000,12000000,en,weekend_home,Weekend farmhouse parcel enquiry",
].join("\r\n");

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/** Neutralize spreadsheet formula injection by prefixing =, +, -, @, tab, or CR with `'`. */
export function escapeCsvFormulaCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (
    safe.includes(",") ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r")
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function stringifyCsvRows(
  headers: string[],
  rows: readonly (readonly unknown[])[],
): string {
  const lines = [
    headers.map((h) => escapeCsvFormulaCell(h)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvFormulaCell(cell)).join(",")),
  ];
  return lines.join("\r\n");
}

export function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function isLikelyNonCsvBuffer(
  buffer: Buffer,
  filename?: string,
  mimetype?: string,
): string | null {
  if (buffer.byteLength === 0) {
    return "Uploaded CSV file is empty";
  }
  if (buffer.byteLength > MAX_CSV_BYTES) {
    return "CSV upload exceeds the 2 MB size limit";
  }
  if (filename) {
    const lower = filename.toLowerCase().trim();
    if (lower && !lower.endsWith(".csv") && !lower.endsWith(".txt")) {
      return "Only CSV files (.csv) are accepted";
    }
  }
  if (mimetype) {
    const cleanMime = mimetype.split(";")[0]?.trim().toLowerCase() ?? "";
    const allowedMimes = new Set([
      "text/csv",
      "application/csv",
      "application/vnd.ms-excel",
      "text/plain",
      "application/octet-stream",
    ]);
    if (cleanMime && !allowedMimes.has(cleanMime)) {
      return `Unsupported file type (${cleanMime}). Upload a .csv file.`;
    }
  }
  // Reject PK zip / XLSX magic bytes and binary NUL bytes
  if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    return "Excel workbook (.xlsx/.zip) detected — export as CSV (UTF-8) before uploading";
  }
  const sampleLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buffer[i] === 0x00) {
      return "Binary file detected — only plain-text UTF-8 CSV files are accepted";
    }
  }
  return null;
}

/** Detect Excel phone corruption: scientific notation, float decimals, or truncated numbers. */
export function detectExcelPhoneQuirk(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[eE][+-]?\d+/.test(trimmed)) {
    return "Phone is formatted in Excel scientific notation — reformat the column as Text and re-export CSV";
  }
  if (/^\d+\.\d+$/.test(trimmed)) {
    return "Phone contains decimal formatting — reformat as Text without decimals";
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length > 0 && digits.length < 10) {
    return "Phone appears truncated or missing leading digits (minimum 10 digits required)";
  }
  if (digits.length === 10 && !/^[6-9]/.test(digits) && !trimmed.startsWith("+")) {
    return "10-digit number lost its country prefix or leading digit — provide E.164 (+...) or Indian mobile starting with 6-9";
  }
  return null;
}

const HEADER_ALIASES: Record<CrmImportField, string[]> = {
  fullName: ["fullname", "name", "leadname", "buyername", "customername", "contactname"],
  phone: ["phone", "mobile", "mobilenumber", "phonenumber", "whatsapp", "contact", "tel"],
  email: ["email", "emailaddress", "mail"],
  locality: ["locality", "area", "location", "city", "micro-market", "micromarket"],
  projectName: ["project", "projectname", "property", "layout"],
  budgetMinInr: ["budgetmin", "budgetmininr", "minbudget", "budgetfrom"],
  budgetMaxInr: ["budgetmax", "budgetmaxinr", "maxbudget", "budgetto", "budget"],
  preferredLanguage: ["language", "preferredlanguage", "lang"],
  buyerType: ["buyertype", "buyer", "segment"],
  note: ["note", "notes", "remarks", "comment", "comments"],
  tags: ["tags", "tag", "labels"],
};

function normHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function suggestColumnMapping(headers: string[]): CsvColumnMapping {
  const mapping: CsvColumnMapping = {};
  const used = new Set<string>();

  for (const field of CRM_IMPORT_FIELDS) {
    const aliases = HEADER_ALIASES[field];
    const match = headers.find((header) => {
      if (used.has(header)) return false;
      const clean = normHeader(header);
      return aliases.some((alias) => clean === alias || clean.includes(alias));
    });
    mapping[field] = match ?? null;
    if (match) used.add(match);
  }
  return mapping;
}

export interface ParsedCsvDocument {
  headers: string[];
  delimiter: string;
  records: Array<{ rowNumber: number; cells: Record<string, string> }>;
}

export function parseCsvBuffer(params: {
  buffer: Buffer;
  filename?: string;
  mimetype?: string;
}): ParsedCsvDocument {
  const err = isLikelyNonCsvBuffer(params.buffer, params.filename, params.mimetype);
  if (err) {
    throw new Error(err);
  }

  const text = stripUtf8Bom(params.buffer.toString("utf8"));
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t", "|"],
  });

  if (parsed.data.length === 0) {
    throw new Error("CSV contains no header or data rows");
  }

  const rawHeaders = parsed.data[0] ?? [];
  const headers = rawHeaders.map((h, i) => {
    const cleaned = String(h ?? "").trim();
    return cleaned || `Column_${i + 1}`;
  });

  const dataRows = parsed.data.slice(1);
  if (dataRows.length === 0) {
    throw new Error("CSV contains a header row but no buyer rows");
  }
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new Error(`CSV exceeds the maximum limit of ${MAX_CSV_ROWS} rows`);
  }

  const records = dataRows.map((rowArr, idx) => {
    const cells: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      cells[h] = String(rowArr[colIdx] ?? "").trim();
    });
    return {
      rowNumber: idx + 2, // 1-indexed including header row
      cells,
    };
  });

  return {
    headers,
    delimiter: parsed.meta.delimiter || ",",
    records,
  };
}

export interface ClassifiedCsvRow {
  rowNumber: number;
  status: "new" | "duplicate" | "invalid";
  reason: string | null;
  fullName: string;
  rawPhone: string | null;
  phoneE164: string | null;
  email: string | null;
  locality: string | null;
  projectId: string | null;
  projectName: string | null;
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  preferredLanguage: "en" | "kn" | "hi";
  buyerType: "end_user" | "investor" | "nri" | "weekend_home";
  note: string | null;
  tags: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseLanguage(raw: string): "en" | "kn" | "hi" {
  const v = raw.trim().toLowerCase();
  if (v === "kn" || v.startsWith("kan")) return "kn";
  if (v === "hi" || v.startsWith("hin")) return "hi";
  return "en";
}

function parseBuyerType(
  raw: string,
): "end_user" | "investor" | "nri" | "weekend_home" {
  const v = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (v === "investor") return "investor";
  if (v === "nri") return "nri";
  if (v === "weekend_home" || v.includes("weekend")) return "weekend_home";
  return "end_user";
}

function parseBudget(raw: string): { value: number | null; valid: boolean } {
  const cleaned = raw.trim().replace(/[₹,\s]/g, "");
  if (!cleaned) return { value: null, valid: true };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, valid: false };
  }
  return { value: Math.round(num), valid: true };
}

export function classifyCsvRows(params: {
  records: ParsedCsvDocument["records"];
  mapping: CsvColumnMapping;
  existingPhones: Set<string>;
  existingEmails: Set<string>;
  projectsByName: Map<string, { id: string; name: string }>;
}): ClassifiedCsvRow[] {
  const seenPhones = new Set<string>(params.existingPhones);
  const seenEmails = new Set<string>(params.existingEmails);

  const readField = (
    cells: Record<string, string>,
    field: CrmImportField,
  ): string => {
    const col = params.mapping[field];
    return col ? (cells[col] ?? "").trim() : "";
  };

  return params.records.map((rec) => {
    const fullName = readField(rec.cells, "fullName");
    const rawPhone = readField(rec.cells, "phone");
    const rawEmail = readField(rec.cells, "email").toLowerCase();
    const locality = readField(rec.cells, "locality") || null;
    const rawProject = readField(rec.cells, "projectName");
    const rawMin = readField(rec.cells, "budgetMinInr");
    const rawMax = readField(rec.cells, "budgetMaxInr");
    const preferredLanguage = parseLanguage(
      readField(rec.cells, "preferredLanguage"),
    );
    const buyerType = parseBuyerType(readField(rec.cells, "buyerType"));
    const note = readField(rec.cells, "note") || null;
    const rawTags = readField(rec.cells, "tags");
    const tags = rawTags
      ? rawTags
          .split(/[|,]/)
          .map((t) => t.trim().toLowerCase().replace(/\s+/g, "-"))
          .filter(Boolean)
      : [];

    const makeResult = (
      status: ClassifiedCsvRow["status"],
      reason: string | null,
      phoneE164: string | null,
      email: string | null,
      budgetMinInr: number | null,
      budgetMaxInr: number | null,
      matchedProj: { id: string; name: string } | undefined,
    ): ClassifiedCsvRow => ({
      rowNumber: rec.rowNumber,
      status,
      reason,
      fullName,
      rawPhone: rawPhone || null,
      phoneE164,
      email,
      locality,
      projectId: matchedProj?.id ?? null,
      projectName: matchedProj?.name ?? (rawProject || null),
      budgetMinInr,
      budgetMaxInr,
      preferredLanguage,
      buyerType,
      note,
      tags,
    });

    const matchedProj = rawProject
      ? params.projectsByName.get(rawProject.toLowerCase())
      : undefined;

    if (fullName.length < 2) {
      return makeResult(
        "invalid",
        "Full name is required (min 2 characters)",
        null,
        rawEmail || null,
        null,
        null,
        matchedProj,
      );
    }

    if (rawPhone) {
      const quirk = detectExcelPhoneQuirk(rawPhone);
      if (quirk) {
        return makeResult(
          "invalid",
          quirk,
          null,
          rawEmail || null,
          null,
          null,
          matchedProj,
        );
      }
    }

    const phoneE164 = rawPhone ? normalizePhoneE164(rawPhone) : null;
    if (rawPhone && !phoneE164) {
      return makeResult(
        "invalid",
        "Unrecognized phone number format (expected Indian 10-digit or +E.164)",
        null,
        rawEmail || null,
        null,
        null,
        matchedProj,
      );
    }

    if (rawEmail && !EMAIL_RE.test(rawEmail)) {
      return makeResult(
        "invalid",
        "Invalid email address",
        phoneE164,
        rawEmail,
        null,
        null,
        matchedProj,
      );
    }

    const email = rawEmail || null;
    if (!phoneE164 && !email) {
      return makeResult(
        "invalid",
        "At least a valid phone number or email is required",
        null,
        null,
        null,
        null,
        matchedProj,
      );
    }

    const minB = parseBudget(rawMin);
    const maxB = parseBudget(rawMax);
    if (!minB.valid || !maxB.valid) {
      return makeResult(
        "invalid",
        "Budget must be a positive number in INR",
        phoneE164,
        email,
        null,
        null,
        matchedProj,
      );
    }

    if (phoneE164 && seenPhones.has(phoneE164)) {
      return makeResult(
        "duplicate",
        `Duplicate phone number (${phoneE164})`,
        phoneE164,
        email,
        minB.value,
        maxB.value,
        matchedProj,
      );
    }
    if (email && seenEmails.has(email)) {
      return makeResult(
        "duplicate",
        `Duplicate email (${email})`,
        phoneE164,
        email,
        minB.value,
        maxB.value,
        matchedProj,
      );
    }

    if (phoneE164) seenPhones.add(phoneE164);
    if (email) seenEmails.add(email);

    return makeResult(
      "new",
      null,
      phoneE164,
      email,
      minB.value,
      maxB.value,
      matchedProj,
    );
  });
}
