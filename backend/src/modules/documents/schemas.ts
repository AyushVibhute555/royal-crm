import { z } from "zod";
import { AREA_UNITS } from "../inventory/units-money.js";

export const uuidSchema = z.string().uuid();

export const costSheetBodySchema = z.object({
  assetType: z.enum(["plot", "parcel"]),
  assetId: uuidSchema,
  leadId: uuidSchema,
  areaUnit: z.enum(AREA_UNITS).default("sqft"),
  otherCharges: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Charge label required").max(80),
        amountInr: z.number().int().min(0).max(1_000_000_000),
      }),
    )
    .max(10, "At most 10 other-charge lines are allowed")
    .default([]),
});

export const downloadQuerySchema = z.object({
  download: z
    .enum(["1", "0", "true", "false"])
    .optional()
    .transform((v) => v === "1" || v === "true"),
});

export const bookingDocParamsSchema = z.object({
  bookingId: uuidSchema,
});

export const projectDocParamsSchema = z.object({
  projectId: uuidSchema,
  kind: z.enum(["brochure", "layout-sheet", "approvals-checklist"]),
});

export const leadDocsParamsSchema = z.object({
  leadId: uuidSchema,
});

export const leadDocumentsListResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      documentNumber: z.string(),
      documentType: z.string(),
      title: z.string(),
      isSample: z.boolean(),
      bookingId: z.string().uuid().nullable(),
      projectId: z.string().uuid().nullable(),
      plotId: z.string().uuid().nullable(),
      parcelId: z.string().uuid().nullable(),
      generatedAt: z.string(),
      generatedByName: z.string().nullable(),
    }),
  ),
});
