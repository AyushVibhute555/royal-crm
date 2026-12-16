import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import type {
  AnyDocumentViewModel,
  BookingAckViewModel,
  CostSheetViewModel,
  PdfMetaBlock,
  SampleProjectDocViewModel,
} from "./view-models.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveFontDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../../assets/fonts"),
    path.resolve(__dirname, "../../../../assets/fonts"),
    path.resolve(process.cwd(), "assets/fonts"),
    path.resolve(process.cwd(), "backend/assets/fonts"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "NotoSans-Regular.ttf"))) {
      return dir;
    }
  }
  throw new Error("Embedded NotoSans font directory not found under assets/fonts");
}

export function getEmbeddedFontPaths() {
  const dir = resolveFontDir();
  return {
    regular: path.join(dir, "NotoSans-Regular.ttf"),
    bold: path.join(dir, "NotoSans-Bold.ttf"),
    license: path.join(dir, "OFL.txt"),
  };
}

function drawWatermarkIfNeeded(
  doc: PDFKit.PDFDocument,
  watermarkText: string | null,
) {
  if (!watermarkText) return;
  const cx = doc.page.width / 2;
  const cy = doc.page.height / 2;
  doc.save();
  doc.translate(cx, cy);
  doc.rotate(-35);
  doc.font("NotoSans-Bold").fontSize(26).fillColor("#b45309").fillOpacity(0.14);
  doc.text(watermarkText, -220, -15, {
    width: 440,
    align: "center",
    lineBreak: false,
  });
  doc.restore();
  doc.fillOpacity(1).fillColor("#111827");
}

function drawHeaderAndFooter(
  doc: PDFKit.PDFDocument,
  meta: PdfMetaBlock,
  title: string,
  subtitle: string,
) {
  drawWatermarkIfNeeded(doc, meta.watermarkText);

  doc
    .rect(40, 36, doc.page.width - 80, 62)
    .fill("#0f172a");

  doc
    .font("NotoSans-Bold")
    .fontSize(15)
    .fillColor("#f8fafc")
    .text("ROYAL INFRA REALTY", 54, 48);

  doc
    .font("NotoSans-Regular")
    .fontSize(9.5)
    .fillColor("#cbd5e1")
    .text(title, 54, 69);

  doc
    .font("NotoSans-Bold")
    .fontSize(9)
    .fillColor("#fcd34d")
    .text(`Doc #: ${meta.documentNumber}`, 360, 50, {
      width: 185,
      align: "right",
    });

  doc
    .font("NotoSans-Regular")
    .fontSize(8)
    .fillColor("#cbd5e1")
    .text(`Generated: ${meta.generatedAtIST}`, 340, 64, {
      width: 205,
      align: "right",
    })
    .text(`By: ${meta.generatedByName}`, 340, 76, {
      width: 205,
      align: "right",
    });

  doc.fillColor("#111827");
  doc.y = 114;

  doc
    .font("NotoSans-Bold")
    .fontSize(13)
    .fillColor("#0f172a")
    .text(subtitle, 40, doc.y);

  doc.moveDown(0.5);
}

function drawFooter(doc: PDFKit.PDFDocument, note: string) {
  const y = doc.page.height - 62;
  doc
    .moveTo(40, y - 6)
    .lineTo(doc.page.width - 40, y - 6)
    .strokeColor("#cbd5e1")
    .lineWidth(0.75)
    .stroke();
  doc
    .font("NotoSans-Regular")
    .fontSize(8)
    .fillColor("#475569")
    .text(note, 40, y, { width: doc.page.width - 80, align: "left" });
}

function drawKeyValueGrid(
  doc: PDFKit.PDFDocument,
  rows: { label: string; value: string }[],
) {
  let y = doc.y + 4;
  for (const row of rows) {
    doc
      .font("NotoSans-Bold")
      .fontSize(9.5)
      .fillColor("#334155")
      .text(row.label, 42, y, { width: 170 });
    doc
      .font("NotoSans-Regular")
      .fontSize(9.5)
      .fillColor("#0f172a")
      .text(row.value, 220, y, { width: 325 });
    y = Math.max(y + 18, doc.y + 5);
  }
  doc.y = y + 6;
}

function renderCostSheetBody(doc: PDFKit.PDFDocument, vm: CostSheetViewModel) {
  drawHeaderAndFooter(
    doc,
    vm.meta,
    vm.title,
    `${vm.projectName} — ${vm.unitLabel}`,
  );

  doc
    .font("NotoSans-Regular")
    .fontSize(9)
    .fillColor("#334155")
    .text(`${vm.projectLocation}  |  ${vm.reraLine}`, 40, doc.y);
  doc.moveDown(0.8);

  drawKeyValueGrid(doc, [
    { label: "Prepared For (Buyer Name)", value: vm.buyerName },
    { label: "Unit & Orientation", value: `${vm.unitLabel} (${vm.facingLabel})` },
    { label: "Area (Canonical Sq Ft)", value: vm.areaSqftLabel },
    { label: "Area (Preferred Unit)", value: vm.preferredAreaLabel },
    { label: "Quoted Rate", value: vm.ratePerSqftFormatted },
    {
      label: "Estimate Validity",
      value: `${vm.validityDays} days (valid until ${vm.validUntilDateIST})`,
    },
  ]);

  doc
    .font("NotoSans-Bold")
    .fontSize(10.5)
    .fillColor("#0f172a")
    .text("Cost Breakdown (INR)", 40, doc.y + 4);
  doc.moveDown(0.35);

  const lines: { label: string; amount: string; bold?: boolean }[] = [
    { label: "Basic Unit Cost", amount: vm.basicCostFormatted },
    ...vm.otherCharges.map((c) => ({
      label: c.label,
      amount: c.amountFormatted,
    })),
    { label: "Total Indicative Cost", amount: vm.totalFormatted, bold: true },
  ];

  let tableY = doc.y;
  for (const line of lines) {
    if (line.bold) {
      doc
        .rect(40, tableY - 2, doc.page.width - 80, 22)
        .fill("#f1f5f9");
    }
    doc
      .font(line.bold ? "NotoSans-Bold" : "NotoSans-Regular")
      .fontSize(line.bold ? 10.5 : 9.5)
      .fillColor("#0f172a")
      .text(line.label, 48, tableY + 3, { width: 320 });
    doc
      .font(line.bold ? "NotoSans-Bold" : "NotoSans-Regular")
      .fontSize(line.bold ? 10.5 : 9.5)
      .fillColor("#0f172a")
      .text(line.amount, 375, tableY + 3, { width: 170, align: "right" });
    tableY += 22;
  }

  doc
    .font("NotoSans-Regular")
    .fontSize(9)
    .fillColor("#334155")
    .text(`Amount in Words: ${vm.totalInWords}`, 40, tableY + 10, {
      width: doc.page.width - 80,
    });

  drawFooter(doc, vm.indicativeNote);
}

function renderBookingAckBody(
  doc: PDFKit.PDFDocument,
  vm: BookingAckViewModel,
) {
  drawHeaderAndFooter(
    doc,
    vm.meta,
    vm.title,
    `Booking ${vm.bookingNumber} — ${vm.projectName}`,
  );

  doc
    .font("NotoSans-Regular")
    .fontSize(9)
    .fillColor("#334155")
    .text(`${vm.projectLocation}  |  ${vm.reraLine}`, 40, doc.y);
  doc.moveDown(0.7);

  drawKeyValueGrid(doc, [
    { label: "Booking Number", value: vm.bookingNumber },
    { label: "Booking Date (IST)", value: vm.bookedDateIST },
    { label: "Customer Name", value: vm.buyerName },
    { label: "Allotted Unit", value: `${vm.unitLabel} — ${vm.areaLabel}` },
    { label: "Base Price", value: vm.basePriceFormatted },
    { label: "Approved Discount", value: vm.discountFormatted },
    { label: "Agreed Consideration", value: `${vm.agreedPriceFormatted} (${vm.agreedPriceInWords})` },
    { label: "Booking Token Amount", value: vm.tokenAmountFormatted },
    { label: "Net Paid to Date", value: vm.netPaidFormatted },
    { label: "Outstanding Balance", value: vm.outstandingFormatted },
  ]);

  doc
    .font("NotoSans-Bold")
    .fontSize(10.5)
    .fillColor("#0f172a")
    .text("Payment Schedule Milestones", 40, doc.y + 4);

  let y = doc.y + 18;
  doc
    .rect(40, y - 3, doc.page.width - 80, 19)
    .fill("#e2e8f0");
  doc
    .font("NotoSans-Bold")
    .fontSize(9)
    .fillColor("#0f172a")
    .text("#", 46, y, { width: 22 })
    .text("Milestone", 72, y, { width: 260 })
    .text("Due Date", 340, y, { width: 90 })
    .text("Amount (INR)", 435, y, { width: 110, align: "right" });

  y += 20;
  for (const ms of vm.milestones) {
    doc
      .font("NotoSans-Regular")
      .fontSize(9)
      .fillColor("#0f172a")
      .text(String(ms.sortOrder), 46, y, { width: 22 })
      .text(ms.milestoneName, 72, y, { width: 260 })
      .text(ms.dueDate, 340, y, { width: 90 })
      .text(ms.amountFormatted, 435, y, { width: 110, align: "right" });
    y += 18;
  }

  doc
    .font("NotoSans-Bold")
    .fontSize(9)
    .fillColor("#92400e")
    .text(vm.termsNotice, 40, y + 10, { width: doc.page.width - 80 });

  let clauseY = doc.y + 6;
  doc.font("NotoSans-Regular").fontSize(8.2).fillColor("#334155");
  for (const clause of vm.termsClauses) {
    doc.text(`• ${clause}`, 44, clauseY, { width: doc.page.width - 88 });
    clauseY = doc.y + 3;
  }

  drawFooter(
    doc,
    "Booking Acknowledgement only — not a registered Sale Agreement or Conveyance Deed.",
  );
}

function renderSampleProjectBody(
  doc: PDFKit.PDFDocument,
  vm: SampleProjectDocViewModel,
) {
  drawHeaderAndFooter(
    doc,
    vm.meta,
    `[${vm.sampleBadge}] ${vm.title}`,
    `${vm.projectName} (${vm.projectTypeLabel})`,
  );

  doc
    .font("NotoSans-Regular")
    .fontSize(9)
    .fillColor("#334155")
    .text(`${vm.projectLocation}  |  ${vm.reraLine}`, 40, doc.y);
  doc.moveDown(0.5);
  doc
    .font("NotoSans-Regular")
    .fontSize(9.5)
    .fillColor("#0f172a")
    .text(vm.description, 40, doc.y, { width: doc.page.width - 80 });
  doc.moveDown(0.8);

  drawKeyValueGrid(doc, vm.summaryRows);

  for (const section of vm.bulletSections) {
    doc
      .font("NotoSans-Bold")
      .fontSize(10.5)
      .fillColor("#0f172a")
      .text(section.heading, 40, doc.y + 4);
    doc.moveDown(0.3);
    doc.font("NotoSans-Regular").fontSize(9).fillColor("#334155");
    for (const item of section.items) {
      doc.text(`• ${item}`, 48, doc.y + 2, { width: doc.page.width - 92 });
    }
    doc.moveDown(0.5);
  }

  drawFooter(doc, vm.sampleDisclaimer);
}

/**
 * Renders any M3b PDF document strictly in memory and returns a Buffer.
 * Never writes PDF files to disk.
 */
export async function renderDocumentPdfBuffer(
  viewModel: AnyDocumentViewModel,
): Promise<Buffer> {
  const fonts = getEmbeddedFontPaths();
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 40,
      info: {
        Title: viewModel.title,
        Author: "Royal Infra Realty CRM",
        Subject: viewModel.meta.documentNumber,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("NotoSans-Regular", fonts.regular);
    doc.registerFont("NotoSans-Bold", fonts.bold);

    if (viewModel.kind === "cost_sheet") {
      renderCostSheetBody(doc, viewModel);
    } else if (viewModel.kind === "booking_acknowledgement") {
      renderBookingAckBody(doc, viewModel);
    } else {
      renderSampleProjectBody(doc, viewModel);
    }

    doc.end();
  });
}
