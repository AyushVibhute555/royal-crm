import { z } from "zod";
import { safeFreeTextReason, safeOptionalFreeText } from "../governance/pii.js";

const sectionVersionSchema = z.string().datetime();

export const teamRolePatchSchema = z.object({
  sectionVersion: sectionVersionSchema,
  reason: z.string().trim().min(3).max(240).refine(safeOptionalFreeText, "Do not enter personal data").optional(),
  confirmation: z.string().trim().max(80).optional(),
  role: z.enum(["owner_admin", "manager", "agent", "marketing"]).optional(),
  isActive: z.boolean().optional(),
}).strict().refine((body) => body.role !== undefined || body.isActive !== undefined, {
  message: "At least one role or active state change is required",
});

export const assignmentSlaPatchSchema = z.object({
  sectionVersion: sectionVersionSchema,
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
  strategy: z.enum([
    "round_robin",
    "by_project",
    "by_language",
    "least_loaded",
    "by_project_and_language",
  ]),
  slaMinutes: z.number().int().min(1).max(1440),
  workingHours: z.object({
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  }).strict(),
}).strict();

export const assignmentPreviewSchema = z.object({
  preferredLanguage: z.enum(["en", "kn", "hi"]),
  projectId: z.string().uuid().nullable().default(null),
  strategy: z.enum([
    "round_robin",
    "by_project",
    "by_language",
    "least_loaded",
    "by_project_and_language",
  ]),
}).strict();

export const publicBrandingPatchSchema = z.object({
  sectionVersion: sectionVersionSchema,
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
  companyName: z.string().trim().min(2).max(120).optional(),
  brandColor: z.enum(["#292722", "#1F2937", "#172554", "#3F2A20", "#334155"]).optional(),
  publicWhatsappNumber: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional(),
  consentNoticeText: z.string().trim().min(10).max(4000).optional(),
}).strict().refine((body) =>
  body.companyName !== undefined ||
  body.brandColor !== undefined ||
  body.publicWhatsappNumber !== undefined ||
  body.consentNoticeText !== undefined,
{ message: "At least one public branding value is required" });

export const templateCreateSettingsSchema = z.object({
  sectionVersion: sectionVersionSchema,
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
  name: z.string().trim().min(2).max(120),
  category: z.enum(["marketing", "utility", "authentication"]),
  language: z.enum(["en", "kn", "hi"]),
  body: z.string().trim().min(5).max(1024).refine((body) => !/[<>]/.test(body), {
    message: "Template body must be plain text",
  }),
  variables: z.array(z.enum(["name", "project_name", "site_visit_date", "amount", "phone"])).max(10).default([]),
  isReraRequired: z.boolean().default(false),
  needsNativeReview: z.boolean().default(false),
  providerTemplateName: z.string().trim().max(120).optional().nullable(),
}).strict();

export const templatePatchSettingsSchema = z.object({
  sectionVersion: sectionVersionSchema,
  reason: z.string().trim().min(3).max(240).refine(safeFreeTextReason, "Do not enter personal data"),
  name: z.string().trim().min(2).max(120).optional(),
  category: z.enum(["marketing", "utility", "authentication"]).optional(),
  language: z.enum(["en", "kn", "hi"]).optional(),
  body: z.string().trim().min(5).max(1024).refine((body) => !/[<>]/.test(body), {
    message: "Template body must be plain text",
  }).optional(),
  variables: z.array(z.enum(["name", "project_name", "site_visit_date", "amount", "phone"])).max(10).optional(),
  isReraRequired: z.boolean().optional(),
  needsNativeReview: z.boolean().optional(),
  providerTemplateName: z.string().trim().max(120).optional().nullable(),
}).strict();
