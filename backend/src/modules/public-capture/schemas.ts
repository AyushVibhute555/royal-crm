import { z } from "zod";
import { publicConsentNoticeSchema } from "../landing-pages/schemas.js";

export const publicSlugParamsSchema = z.object({
  slug: z.string().trim().min(3).max(60).toLowerCase(),
});

export const publicTokenResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  minSubmitDelayMs: z.number(),
});

export const publicViewResponseSchema = z.object({
  counted: z.boolean(),
});

export const publicSubmitBodySchema = z.object({
  formToken: z.string().min(10).max(600),
  fullName: z.string().trim().min(2, "Please enter your full name").max(120),
  phone: z.string().trim().min(6, "Please enter a valid phone number").max(24),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address")
    .max(160)
    .optional()
    .or(z.literal(""))
    .nullable(),
  preferredLanguage: z.enum(["en", "kn", "hi"]).default("en"),
  city: z.string().trim().max(100).optional().nullable(),
  locality: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  consentEnquiry: z.boolean(),
  consentMarketing: z.boolean().default(false),
  // Honeypot field: real humans leave this blank.
  website: z.string().max(200).optional().default(""),
  utmSource: z.string().trim().max(120).optional().nullable(),
  utmMedium: z.string().trim().max(120).optional().nullable(),
  utmCampaign: z.string().trim().max(120).optional().nullable(),
  utmContent: z.string().trim().max(120).optional().nullable(),
  utmTerm: z.string().trim().max(120).optional().nullable(),
  fbclid: z.string().trim().max(120).optional().nullable(),
  gclid: z.string().trim().max(120).optional().nullable(),
  referrer: z.string().trim().max(200).optional().nullable(),
});

export const publicSubmitResponseSchema = z.object({
  ok: z.literal(true),
  message: z.string(),
  redirectTo: z.string(),
});

export const publicLegalResponseSchema = z.object({
  companyName: z.string(),
  legalNoticeLabel: z.string(),
  consentNotice: publicConsentNoticeSchema,
  privacySections: z.array(
    z.object({
      heading: z.string(),
      body: z.string(),
    }),
  ),
  termsSections: z.array(
    z.object({
      heading: z.string(),
      body: z.string(),
    }),
  ),
});

export const demoClientIpResponseSchema = z.object({
  clientIp: z.string(),
  trustedProxyHops: z.number(),
  xForwardedForPresent: z.boolean(),
});
