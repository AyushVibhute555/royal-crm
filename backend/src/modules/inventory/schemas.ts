import { z } from "zod";
import { safeOptionalFreeText } from "../governance/pii.js";
import { userRoleSchema } from "../auth/schemas.js";

export const inventoryStatusSchema = z.enum([
  "available",
  "hold",
  "booked",
  "sold",
]);

export const areaUnitSchema = z.enum([
  "sqft",
  "sqyd",
  "sqm",
  "gunta",
  "cent",
  "acre",
]);

export const reraStatusSchema = z.enum(["registered", "not_applicable"]);

export const projectCountsSchema = z.object({
  total: z.number(),
  available: z.number(),
  hold: z.number(),
  booked: z.number(),
  sold: z.number(),
  salesProgressPct: z.number(),
});

export const projectSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  city: z.string(),
  locality: z.string(),
  projectType: z.enum(["plotted_layout", "farm_land"]),
  reraStatus: reraStatusSchema,
  reraNumber: z.string().nullable(),
  reraDeclaration: z.string().nullable(),
  description: z.string().nullable(),
  startingPriceInr: z.number().nullable(),
  counts: projectCountsSchema,
});

export const projectsListResponseSchema = z.object({
  role: userRoleSchema,
  serverNow: z.string(),
  items: z.array(projectSummarySchema),
});

export const projectBoardQuerySchema = z.object({
  status: inventoryStatusSchema.optional(),
  facing: z.string().trim().optional(),
  minSqft: z.coerce.number().nonnegative().optional(),
  maxSqft: z.coerce.number().nonnegative().optional(),
  minPriceInr: z.coerce.number().nonnegative().optional(),
  maxPriceInr: z.coerce.number().nonnegative().optional(),
  q: z.string().trim().optional(),
});

export const projectIdParamsSchema = z.object({
  projectId: z.string().uuid(),
});

export const plotIdParamsSchema = z.object({
  plotId: z.string().uuid(),
});

export const holdIdParamsSchema = z.object({
  holdId: z.string().uuid(),
});

export const plotItemSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  plotNumber: z.string(),
  areaSqft: z.number(),
  facing: z.string(),
  pricePerSqft: z.number(),
  totalPriceInr: z.number(),
  status: inventoryStatusSchema,
  boardRow: z.number(),
  boardCol: z.number(),
  dimensionsLabel: z.string().nullable(),
  isCorner: z.boolean(),
  holdId: z.string().nullable(),
  holdLeadId: z.string().nullable(),
  holdLeadName: z.string().nullable(),
  heldByUserId: z.string().nullable(),
  heldByName: z.string().nullable(),
  holdDisplayLabel: z.string().nullable(),
  holdExpiresAt: z.string().nullable(),
  canReleaseHold: z.boolean(),
  canExtendHold: z.boolean(),
});

export const parcelItemSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  parcelCode: z.string(),
  surveyNumber: z.string(),
  areaSqft: z.number(),
  displayUnit: z.string(),
  pricePerSqft: z.number(),
  totalPriceInr: z.number(),
  status: inventoryStatusSchema,
  waterSource: z.string().nullable(),
  roadAccess: z.string().nullable(),
  holdId: z.string().nullable(),
  holdLeadId: z.string().nullable(),
  holdLeadName: z.string().nullable(),
  heldByUserId: z.string().nullable(),
  heldByName: z.string().nullable(),
  holdDisplayLabel: z.string().nullable(),
  holdExpiresAt: z.string().nullable(),
  canReleaseHold: z.boolean(),
  canExtendHold: z.boolean(),
});

export const projectDetailResponseSchema = z.object({
  role: userRoleSchema,
  serverNow: z.string(),
  restrictedForRole: z.boolean(),
  project: projectSummarySchema,
  layout: z
    .object({
      id: z.string(),
      name: z.string(),
      gridCols: z.number(),
      gridRows: z.number(),
    })
    .nullable(),
  facings: z.array(z.string()),
  plots: z.array(plotItemSchema),
  parcels: z.array(parcelItemSchema),
});

export const plotDetailResponseSchema = z.object({
  role: userRoleSchema,
  serverNow: z.string(),
  project: z.object({
    id: z.string(),
    name: z.string(),
    reraStatus: reraStatusSchema,
    reraNumber: z.string().nullable(),
    reraDeclaration: z.string().nullable(),
  }),
  plot: plotItemSchema,
});

export const updateReraBodySchema = z
  .object({
    reraStatus: reraStatusSchema,
    reraNumber: z.string().trim().max(120).optional().nullable(),
    reraDeclaration: z.string().trim().max(240).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (
      val.reraStatus === "registered" &&
      (!val.reraNumber || val.reraNumber.trim().length < 4)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reraNumber"],
        message: "A RERA registration number is required when status is Registered",
      });
    }
    if (
      val.reraStatus === "not_applicable" &&
      (!val.reraDeclaration || val.reraDeclaration.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reraDeclaration"],
        message: "Declaration text is required when RERA status is Not applicable",
      });
    }
  });

export const updatePlotPriceBodySchema = z.object({
  pricePerSqft: z.coerce.number().int().min(50).max(500_000),
});

export const createHoldBodySchema = z.object({
  assetType: z.enum(["plot", "parcel"]),
  assetId: z.string().uuid(),
  leadId: z.string().uuid(),
});

export const extendHoldBodySchema = z.object({
  hours: z.coerce.number().int().min(1).max(168).default(48),
});

export const releaseHoldBodySchema = z.object({
  reason: z.string().trim().max(200).refine(safeOptionalFreeText, "Do not enter personal data").optional(),
});

export const holdMutationResponseSchema = z.object({
  ok: z.boolean(),
  holdId: z.string(),
  assetType: z.enum(["plot", "parcel"]),
  assetId: z.string(),
  status: inventoryStatusSchema,
  expiresAt: z.string().nullable(),
  serverNow: z.string(),
});
