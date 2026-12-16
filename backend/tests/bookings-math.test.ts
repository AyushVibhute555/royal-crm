import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildMilestonesFromTemplate,
  computeBookingLedgerSummary,
  evaluateDiscountPolicy,
  formatBookingNumber,
  formatDocumentNumber,
  getDateStringIST,
  validateScheduleMilestones,
} from "../src/modules/bookings/pricing-schedule.js";
import {
  formatAmountInWordsINR,
  MAX_SUPPORTED_INR,
} from "../src/modules/documents/amount-words.js";
import {
  getEmbeddedFontPaths,
  renderDocumentPdfBuffer,
} from "../src/modules/documents/pdf-generator.js";
import {
  buildBookingAckViewModel,
  buildCostSheetViewModel,
} from "../src/modules/documents/view-models.js";

describe("M3b Schedule Math, Discount Policy, IST Overdue & FIFO", () => {
  it("builds integer schedules that sum strictly to agreedPriceInr with remainder on final milestone", () => {
    const agreed = 5_432_107; // prime-like integer
    for (const template of ["full_30d", "phased", "loan_assisted"] as const) {
      const milestones = buildMilestonesFromTemplate(
        agreed,
        template,
        "2026-12-16",
      );
      const sum = milestones.reduce((s, m) => s + m.amountInr, 0);
      expect(sum).toBe(agreed);
      expect(milestones.every((m) => Number.isInteger(m.amountInr) && m.amountInr > 0)).toBe(true);
    }

    expect(() =>
      validateScheduleMilestones(1_000_000, [
        { milestoneName: "Token", dueDate: "2026-12-16", amountInr: 100_000 },
        { milestoneName: "Balance", dueDate: "2027-01-15", amountInr: 899_999 },
      ]),
    ).toThrow(/must equal agreed price/);
  });

  it("enforces manager discount cap in basis points with exact integer BigInt math", () => {
    // Base = 5,000,000 INR. 200 bps (2%) = exact 100,000 INR discount.
    expect(
      evaluateDiscountPolicy({
        basePriceInr: 5_000_000,
        discountInr: 100_000,
        discountReason: "Within 2% cap",
        role: "manager",
        managerCapBps: 200,
      }),
    ).toMatchObject({
      agreedPriceInr: 4_900_000,
      discountBps: 200,
      exceedsManagerCap: false,
    });

    // Even ₹1 over 200 bps (100,001 on 5,000,000) is blocked for Manager
    expect(() =>
      evaluateDiscountPolicy({
        basePriceInr: 5_000_000,
        discountInr: 100_001,
        discountReason: "Exceeds 2% cap by ₹1",
        role: "manager",
        managerCapBps: 200,
      }),
    ).toThrow(/200 bps/);

    // Owner is permitted above 200 bps
    expect(
      evaluateDiscountPolicy({
        basePriceInr: 5_000_000,
        discountInr: 250_000,
        discountReason: "Owner special discount",
        role: "owner_admin",
        managerCapBps: 200,
      }),
    ).toMatchObject({
      agreedPriceInr: 4_750_000,
      discountBps: 500,
      exceedsManagerCap: true,
    });
  });

  it("computes overdue against Asia/Kolkata midnight, NOT server UTC date", () => {
    // 2026-12-16T18:29:59Z === 2026-12-16 23:59:59 IST (not yet Dec 17 IST)
    const beforeMidnightIST = new Date("2026-12-16T18:29:59.000Z");
    expect(getDateStringIST(beforeMidnightIST)).toBe("2026-12-16");

    // 2026-12-16T18:30:01Z === 2026-12-17 00:00:01 IST (UTC is STILL Dec 16, IST is Dec 17)
    const afterMidnightIST = new Date("2026-12-16T18:30:01.000Z");
    expect(getDateStringIST(afterMidnightIST)).toBe("2026-12-17");

    const installments = [
      {
        id: "inst-1",
        sortOrder: 1,
        milestoneName: "Token",
        dueDate: "2026-12-10",
        amountInr: 100_000,
      },
      {
        id: "inst-2",
        sortOrder: 2,
        milestoneName: "Due Dec 16",
        dueDate: "2026-12-16",
        amountInr: 400_000,
      },
    ];
    const payments = [
      { id: "p-1", amountInr: 100_000, entryType: "payment" as const },
    ];

    const summaryBefore = computeBookingLedgerSummary({
      agreedPriceInr: 500_000,
      bookingStatus: "confirmed",
      installments,
      payments,
      now: beforeMidnightIST,
    });
    expect(summaryBefore.overdueInr).toBe(0);
    expect(summaryBefore.installments[1]?.status).toBe("pending");

    const summaryAfter = computeBookingLedgerSummary({
      agreedPriceInr: 500_000,
      bookingStatus: "confirmed",
      installments,
      payments,
      now: afterMidnightIST,
    });
    expect(summaryAfter.overdueInr).toBe(400_000);
    expect(summaryAfter.installments[1]?.status).toBe("overdue");
  });

  it("allocates payments to installments FIFO by dueDate regardless of payment metadata", () => {
    const summary = computeBookingLedgerSummary({
      agreedPriceInr: 1_000_000,
      bookingStatus: "confirmed",
      installments: [
        {
          id: "inst-late",
          sortOrder: 2,
          milestoneName: "Later Due",
          dueDate: "2027-02-01",
          amountInr: 600_000,
        },
        {
          id: "inst-early",
          sortOrder: 1,
          milestoneName: "Early Due",
          dueDate: "2026-12-10",
          amountInr: 400_000,
        },
      ],
      payments: [{ id: "p-1", amountInr: 500_000, entryType: "payment" }],
      now: new Date("2026-12-16T06:00:00.000Z"),
    });

    // FIFO covers early installment completely (400k), then 100k of later installment
    expect(summary.installments[0]?.id).toBe("inst-early");
    expect(summary.installments[0]?.status).toBe("paid");
    expect(summary.installments[0]?.paidInr).toBe(400_000);
    expect(summary.installments[1]?.status).toBe("partial");
    expect(summary.installments[1]?.paidInr).toBe(100_000);
    expect(summary.overdueInr).toBe(0);
  });

  it("formats booking numbers & document numbers consistently", () => {
    expect(formatBookingNumber("rir", 2026, 1)).toBe("RIR-2026-0001");
    expect(formatBookingNumber("RIR", 2026, 42)).toBe("RIR-2026-0042");
    expect(formatDocumentNumber(2026, 7)).toBe("DOC-2026-0007");
  });
});

describe("M3b Amount-in-Words (Indian Numbering) & Embedded PDF Font", () => {
  it("converts core Indian rupee amounts accurately and rejects invalid bounds", () => {
    expect(formatAmountInWordsINR(0)).toBe("Zero Rupees Only");
    expect(formatAmountInWordsINR(1)).toBe("One Rupee Only");
    expect(formatAmountInWordsINR(100)).toBe("One Hundred Rupees Only");
    expect(formatAmountInWordsINR(100_000)).toBe("One Lakh Rupees Only");
    expect(formatAmountInWordsINR(125_000)).toBe(
      "One Lakh Twenty-Five Thousand Rupees Only",
    );
    expect(formatAmountInWordsINR(1_250_000)).toBe(
      "Twelve Lakh Fifty Thousand Rupees Only",
    );
    expect(formatAmountInWordsINR(10_000_000)).toBe("One Crore Rupees Only");
    expect(formatAmountInWordsINR(MAX_SUPPORTED_INR)).toContain("Crore");

    expect(MAX_SUPPORTED_INR).toBe(9_999_999_999);
    expect(() => formatAmountInWordsINR(-1)).toThrow(RangeError);
    expect(() => formatAmountInWordsINR(12.5)).toThrow(RangeError);
    expect(() => formatAmountInWordsINR(Number.NaN)).toThrow(RangeError);
    expect(() => formatAmountInWordsINR(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => formatAmountInWordsINR(MAX_SUPPORTED_INR + 1)).toThrow(RangeError);
  });

  it("renders Cost Sheet & Booking Acknowledgement PDFs in memory using OFL NotoSans with Rupee sign and no personal contact leaks", async () => {
    const fonts = getEmbeddedFontPaths();
    expect(fs.existsSync(fonts.regular)).toBe(true);
    expect(fs.existsSync(fonts.bold)).toBe(true);
    expect(fs.existsSync(fonts.license)).toBe(true);

    const costVm = buildCostSheetViewModel({
      documentNumber: "DOC-2026-0001",
      generatedAt: new Date("2026-12-16T06:00:00.000Z"),
      generatedByName: "Arjun Rao",
      demoMode: true,
      projectName: "Royal Greens",
      projectCity: "Bengaluru",
      projectLocality: "Devanahalli",
      reraStatus: "registered",
      reraNumber: "PRM/KA/RERA/DEMO/0001",
      reraDeclaration: null,
      buyerName: "Ananya Verma",
      assetType: "plot",
      unitCode: "NS-001",
      facing: "East",
      areaSqft: 1200,
      preferredUnit: "sqyd",
      pricePerSqft: 4500,
      basicCostInr: 5_400_000,
      otherCharges: [{ label: "Clubhouse Corpus", amountInr: 150_000 }],
      validityDays: 7,
    });
    expect(costVm.reraLine).toContain("PRM/KA/RERA/DEMO/0001");
    expect(costVm.meta.filename).not.toContain("Ananya");
    expect(costVm.meta.watermarkText).toBe("SAMPLE, FOR DEMONSTRATION");
    expect(JSON.stringify(costVm)).not.toContain("+91");
    expect(JSON.stringify(costVm)).not.toContain("@");

    const costPdf = await renderDocumentPdfBuffer(costVm);
    expect(costPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(costPdf.length).toBeGreaterThan(2000);

    const ackVm = buildBookingAckViewModel({
      documentNumber: "DOC-2026-0002",
      generatedAt: new Date("2026-12-16T06:00:00.000Z"),
      generatedByName: "Arjun Rao",
      demoMode: true,
      bookingNumber: "RIR-2026-0001",
      bookedAt: new Date("2026-12-16T05:30:00.000Z"),
      projectName: "Royal Farms",
      projectCity: "Gundlupet",
      projectLocality: "Bandipur",
      reraStatus: "not_applicable",
      reraNumber: null,
      reraDeclaration: "Farm agricultural parcels",
      buyerName: "Vikram Iyer",
      assetType: "parcel",
      unitCode: "RF-01",
      areaSqft: 43_560,
      basePriceInr: 9_500_000,
      discountInr: 0,
      agreedPriceInr: 9_500_000,
      tokenAmountInr: 950_000,
      netPaidInr: 950_000,
      outstandingInr: 8_550_000,
      milestones: [
        {
          sortOrder: 1,
          milestoneName: "Booking Token",
          dueDate: "2026-12-16",
          amountInr: 950_000,
        },
        {
          sortOrder: 2,
          milestoneName: "Balance",
          dueDate: "2027-01-15",
          amountInr: 8_550_000,
        },
      ],
      termsNotice: "Template text — to be reviewed by legal counsel.",
      termsClauses: ["Clause 1"],
    });
    expect(ackVm.bookingNumber).toBe("RIR-2026-0001");
    expect(ackVm.reraLine).toContain("Not applicable (as declared by company)");
    expect(ackVm.agreedPriceInWords).toBe("Ninety-Five Lakh Rupees Only");

    const ackPdf = await renderDocumentPdfBuffer(ackVm);
    expect(ackPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
