import { eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { campaigns, creatives } from "../../db/schema/index.js";
import { parseCsvBuffer, stringifyCsvRows } from "../leads/csv.js";
import { AuthorizationError } from "../../middleware/authz.js";
import { parseRupeesToPaise } from "./utm-builder.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ParsedAdSpendRow {
  rowNumber: number;
  spendDate: string;
  campaignId: string;
  utmKey: string;
  creativeId: string | null;
  creativeName: string | null;
  impressions: number;
  clicks: number;
  spendPaise: number;
}

export async function previewAdSpendCsv(input: {
  orgId: string;
  buffer: Buffer;
  filename?: string;
  mimetype?: string;
}) {
  let parsed;
  try {
    parsed = parseCsvBuffer(input);
  } catch (err) {
    throw new AuthorizationError(
      err instanceof Error ? err.message : "Invalid CSV file",
      400,
    );
  }

  const db = getDb();
  const [campaignRows, creativeRows] = await Promise.all([
    db
      .select({ id: campaigns.id, utmKey: campaigns.utmKey })
      .from(campaigns)
      .where(eq(campaigns.orgId, input.orgId)),
    db
      .select({
        id: creatives.id,
        campaignId: creatives.campaignId,
        name: creatives.name,
      })
      .from(creatives)
      .where(eq(creatives.orgId, input.orgId)),
  ]);

  const campaignByUtm = new Map<string, string>();
  for (const c of campaignRows) {
    campaignByUtm.set(c.utmKey.toLowerCase(), c.id);
  }

  const creativeMap = new Map<string, { id: string; name: string }>();
  for (const cr of creativeRows) {
    creativeMap.set(`${cr.campaignId}:${cr.name.trim().toLowerCase()}`, {
      id: cr.id,
      name: cr.name,
    });
  }

  const validRows: ParsedAdSpendRow[] = [];
  const errors: { rowNumber: number; message: string }[] = [];
  const rawErrorRows: Record<string, string>[] = [];

  for (let idx = 0; idx < parsed.records.length; idx += 1) {
    const rec = parsed.records[idx]!;
    const raw = rec.cells;
    const rowNumber = rec.rowNumber;

    const getField = (candidates: string[]) => {
      for (const h of parsed.headers) {
        const lower = h.trim().toLowerCase();
        if (candidates.includes(lower)) {
          return (raw[h] ?? "").trim();
        }
      }
      return "";
    };

    const spendDate = getField(["date", "spend_date"]);
    const utmKeyRaw = getField(["campaign_utm_key", "utm_key", "campaign"]);
    const creativeRaw = getField(["creative", "creative_name"]);
    const impRaw = getField(["impressions", "imps"]) || "0";
    const clkRaw = getField(["clicks"]) || "0";
    const spendRaw = getField(["spend_inr", "spend", "spend_rupees"]);

    const rowErrors: string[] = [];
    if (!DATE_RE.test(spendDate)) {
      rowErrors.push(`Invalid date "${spendDate}" (expected YYYY-MM-DD)`);
    }

    const campaignId = campaignByUtm.get(utmKeyRaw.toLowerCase());
    if (!campaignId) {
      rowErrors.push(`Unknown campaign utm_key "${utmKeyRaw}"`);
    }

    let creativeId: string | null = null;
    let resolvedCreativeName: string | null = null;
    if (creativeRaw && campaignId) {
      const hit = creativeMap.get(`${campaignId}:${creativeRaw.toLowerCase()}`);
      if (!hit) {
        rowErrors.push(
          `Unknown creative "${creativeRaw}" under campaign "${utmKeyRaw}"`,
        );
      } else {
        creativeId = hit.id;
        resolvedCreativeName = hit.name;
      }
    }

    const impressions = Number(impRaw);
    const clicks = Number(clkRaw);
    if (!Number.isInteger(impressions) || impressions < 0) {
      rowErrors.push(`Invalid impressions "${impRaw}"`);
    }
    if (!Number.isInteger(clicks) || clicks < 0) {
      rowErrors.push(`Invalid clicks "${clkRaw}"`);
    }

    let spendPaise = 0;
    try {
      spendPaise = parseRupeesToPaise(spendRaw);
    } catch (err) {
      rowErrors.push(err instanceof Error ? err.message : "Invalid spend");
    }

    if (rowErrors.length > 0) {
      const msg = rowErrors.join("; ");
      errors.push({ rowNumber, message: msg });
      rawErrorRows.push({
        rowNumber: String(rowNumber),
        date: spendDate,
        utm_key: utmKeyRaw,
        creative: creativeRaw,
        spend_inr: spendRaw,
        error: msg,
      });
    } else {
      validRows.push({
        rowNumber,
        spendDate,
        campaignId: campaignId!,
        utmKey: utmKeyRaw,
        creativeId,
        creativeName: resolvedCreativeName,
        impressions,
        clicks,
        spendPaise,
      });
    }
  }

  const errorCsv =
    rawErrorRows.length > 0
      ? stringifyCsvRows(
          ["rowNumber", "date", "utm_key", "creative", "spend_inr", "error"],
          rawErrorRows.map((r) => [
            r.rowNumber!,
            r.date!,
            r.utm_key!,
            r.creative!,
            r.spend_inr!,
            r.error!,
          ]),
        )
      : null;

  return {
    totalRows: parsed.records.length,
    validRowsCount: validRows.length,
    errorRowsCount: errors.length,
    validRows,
    errors,
    errorCsv,
  };
}
