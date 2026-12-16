import { z } from "zod";
import {
  landingPageContentSchema,
  placeholderImageKeySchema,
} from "./content-schema.js";
import { validateLandingSlug } from "./slug-policy.js";

export const landingTemplateSchema = z.enum([
  "plotted_layout",
  "farm_land",
  "nri_investor",
]);

export const landingLanguageSchema = z.enum(["en", "kn", "hi"]);

export const landingPageIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const validatedSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((val, ctx) => {
    const check = validateLandingSlug(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.reason ?? "Invalid slug",
      });
    }
  });

export const createLandingPageBodySchema = z.object({
  slug: validatedSlugSchema,
  title: z.string().trim().min(3).max(160),
  template: landingTemplateSchema.default("plotted_layout"),
  language: landingLanguageSchema.default("en"),
  projectId: z.string().uuid().nullable().optional(),
  campaignId: z.string().uuid().nullable().optional(),
  contentJson: landingPageContentSchema,
});

export const updateLandingPageBodySchema = z.object({
  slug: validatedSlugSchema.optional(),
  title: z.string().trim().min(3).max(160).optional(),
  template: landingTemplateSchema.optional(),
  language: landingLanguageSchema.optional(),
  projectId: z.string().uuid().nullable().optional(),
  campaignId: z.string().uuid().nullable().optional(),
  contentJson: landingPageContentSchema.optional(),
});

export const landingPageSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  publishedTitle: z.string().nullable(),
  template: landingTemplateSchema,
  language: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  projectReraStatus: z.string().nullable(),
  projectReraNumber: z.string().nullable(),
  campaignId: z.string().nullable(),
  campaignName: z.string().nullable(),
  campaignUtmKey: z.string().nullable(),
  viewsCount: z.number(),
  submissionsCount: z.number(),
  conversionRatePct: z.number().nullable(),
  isPublished: z.boolean(),
  publishedAt: z.string().nullable(),
  unpublishedAt: z.string().nullable(),
  updatedAt: z.string(),
  createdAt: z.string(),
});

export const landingPageDetailSchema = landingPageSummarySchema.extend({
  contentJson: landingPageContentSchema,
  publishedContentJson: landingPageContentSchema.nullable(),
  reraLine: z.string(),
});

export const landingPagesListResponseSchema = z.object({
  items: z.array(landingPageSummarySchema),
  placeholderImages: z.array(placeholderImageKeySchema),
});

export const publicConsentNoticeSchema = z.object({
  version: z.string().trim().min(1).max(40),
  enquiryText: z.string().trim().min(10).max(500),
  marketingText: z.string().trim().min(10).max(500),
  noticeHash: z.string(),
});

export const publicLandingSettingsSchema = z.object({
  publicWhatsappNumber: z
    .string()
    .trim()
    .regex(/^\+?[1-9][0-9]{7,14}$/, "Must be an international digits number, e.g. +919800000000")
    .nullable(),
  consentNotice: publicConsentNoticeSchema,
});

export const updatePublicLandingSettingsBodySchema = z.object({
  publicWhatsappNumber: z
    .string()
    .trim()
    .regex(/^\+?[1-9][0-9]{7,14}$/, "Must be an international digits number")
    .nullable()
    .optional(),
  consentVersion: z.string().trim().min(1).max(40).optional(),
  enquiryNoticeText: z.string().trim().min(10).max(500).optional(),
  marketingNoticeText: z.string().trim().min(10).max(500).optional(),
});

export const publicLandingRenderSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  template: landingTemplateSchema,
  defaultLanguage: z.string(),
  isPublished: z.boolean(),
  isPreview: z.boolean(),
  project: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      locality: z.string(),
      reraStatus: z.string(),
      reraNumber: z.string().nullable(),
      reraLine: z.string(),
    })
    .nullable(),
  campaignUtmKey: z.string().nullable(),
  content: landingPageContentSchema,
  whatsappNumber: z.string().nullable(),
  consentNotice: publicConsentNoticeSchema,
});
