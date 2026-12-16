import { describe, expect, it } from "vitest";
import {
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  classifyCsvRows,
  detectExcelPhoneQuirk,
  escapeCsvFormulaCell,
  parseCsvBuffer,
  stringifyCsvRows,
  stripUtf8Bom,
  suggestColumnMapping,
} from "../src/modules/leads/csv.js";

describe("CSV parsing, Excel quirks, mapping, and injection escaping", () => {
  it("neutralizes spreadsheet formula prefixes (= + - @ tab CR)", () => {
    expect(escapeCsvFormulaCell("=CMD|'/C calc'!A0")).toBe(
      "'=CMD|'/C calc'!A0",
    );
    expect(escapeCsvFormulaCell("+123456")).toBe("'+123456");
    expect(escapeCsvFormulaCell("-1+2")).toBe("'-1+2");
    expect(escapeCsvFormulaCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvFormulaCell("=1,2")).toBe('"\'=1,2"');
    expect(escapeCsvFormulaCell("Normal Buyer")).toBe("Normal Buyer");
    expect(escapeCsvFormulaCell(null)).toBe("");

    const csv = stringifyCsvRows(
      ["Name", "Note"],
      [["=EVIL", "Regular note, with comma"]],
    );
    expect(csv).toContain("'=EVIL");
    expect(csv).toContain('"Regular note, with comma"');
  });

  it("strips UTF-8 BOM and auto-detects semicolon / tab delimiters", () => {
    expect(stripUtf8Bom("\uFEFFFull Name,Phone")).toBe("Full Name,Phone");

    const semicolonCsv = Buffer.from(
      "\uFEFFFull Name;Mobile Number;Locality\r\nKaveri Gowda;9845011223;Devanahalli",
      "utf8",
    );
    const parsedSemi = parseCsvBuffer({
      buffer: semicolonCsv,
      filename: "excel-export.csv",
      mimetype: "text/csv",
    });
    expect(parsedSemi.delimiter).toBe(";");
    expect(parsedSemi.headers).toEqual(["Full Name", "Mobile Number", "Locality"]);
    expect(parsedSemi.records).toHaveLength(1);
    expect(parsedSemi.records[0]?.cells["Full Name"]).toBe("Kaveri Gowda");

    const tsvBuffer = Buffer.from(
      "Buyer Name\tPhone\nArjun Rao\t9880112233",
      "utf8",
    );
    const parsedTab = parseCsvBuffer({
      buffer: tsvBuffer,
      filename: "leads.csv",
    });
    expect(parsedTab.delimiter).toBe("\t");
    const mapping = suggestColumnMapping(parsedTab.headers);
    expect(mapping.fullName).toBe("Buyer Name");
    expect(mapping.phone).toBe("Phone");
  });

  it("detects Excel phone scientific notation, floats, and truncated digits", () => {
    expect(detectExcelPhoneQuirk("9.84501E+09")).toMatch(/scientific notation/i);
    expect(detectExcelPhoneQuirk("9845011223.0")).toMatch(/decimal/i);
    expect(detectExcelPhoneQuirk("9845012")).toMatch(/truncated|missing/i);
    expect(detectExcelPhoneQuirk("9845012345")).toBeNull();
    expect(detectExcelPhoneQuirk("+919845012345")).toBeNull();
  });

  it("rejects non-CSV binary files, oversized (>2MB) uploads, and >5000 rows", () => {
    const xlsxZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(() =>
      parseCsvBuffer({ buffer: xlsxZip, filename: "leads.xlsx" }),
    ).toThrow(/only csv|excel workbook/i);

    const tooBig = Buffer.alloc(MAX_CSV_BYTES + 10, "a");
    expect(() =>
      parseCsvBuffer({ buffer: tooBig, filename: "huge.csv" }),
    ).toThrow(/2 MB/i);

    const header = "Full Name,Phone\n";
    const rows = Array.from(
      { length: MAX_CSV_ROWS + 1 },
      (_, i) => `Buyer ${i},98450${String(i).padStart(5, "0")}`,
    ).join("\n");
    expect(() =>
      parseCsvBuffer({
        buffer: Buffer.from(header + rows, "utf8"),
        filename: "many.csv",
      }),
    ).toThrow(/5000 rows/i);
  });

  it("classifies new, in-file/DB duplicate, and invalid rows with E.164 normalization", () => {
    const parsed = parseCsvBuffer({
      buffer: Buffer.from(
        [
          "Full Name,Mobile Number,Email,Locality,Project",
          "Valid Buyer,9845012345,valid@example.invalid,Hebbal,Royal Greens",
          "Existing DB Dup,9000011111,dbdup@example.invalid,Yelahanka,Royal Greens",
          "Infile Dup,09845012345,,Hebbal,Royal Greens",
          "Sci Phone Buyer,9.84501E+09,sci@example.invalid,Mysuru,Royal Heritage Layout",
          "Short Phone,984501,,Gadag,Royal Meadows",
        ].join("\n"),
        "utf8",
      ),
      filename: "mixed.csv",
    });

    const classified = classifyCsvRows({
      records: parsed.records,
      mapping: suggestColumnMapping(parsed.headers),
      existingPhones: new Set(["+919000011111"]),
      existingEmails: new Set(),
      projectsByName: new Map([
        ["royal greens", { id: "proj-1", name: "Royal Greens" }],
      ]),
    });

    expect(classified[0]).toMatchObject({
      status: "new",
      phoneE164: "+919845012345",
      projectId: "proj-1",
    });
    expect(classified[1]).toMatchObject({
      status: "duplicate",
    });
    expect(classified[2]).toMatchObject({
      status: "duplicate",
    });
    expect(classified[3]).toMatchObject({
      status: "invalid",
    });
    expect(classified[3]?.reason).toMatch(/scientific notation/i);
    expect(classified[4]).toMatchObject({
      status: "invalid",
    });
  });
});
