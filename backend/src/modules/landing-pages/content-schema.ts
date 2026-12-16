import { z } from "zod";

export const MAX_LANDING_CONTENT_BYTES = 65_536; // 64 KB
export const MAX_LANDING_SECTIONS = 12;

export const PLACEHOLDER_IMAGE_KEYS = [
  "hero-plotted-layout",
  "hero-farm-land",
  "hero-nri-investor",
  "clubhouse-avenue",
  "green-orchard",
  "plot-masterplan",
  "nri-desk",
] as const;

export const placeholderImageKeySchema = z.enum(PLACEHOLDER_IMAGE_KEYS);

const UNSAFE_HTML_OR_SCRIPT_PATTERN = /<|>|javascript:|data:|vbscript:|on\w+\s*=/i;

export function containsUnsafeMarkup(value: string): boolean {
  return UNSAFE_HTML_OR_SCRIPT_PATTERN.test(value);
}

function safePlainText(maxLen: number, minLen = 0) {
  return z
    .string()
    .trim()
    .min(minLen, minLen > 0 ? "Required" : undefined)
    .max(maxLen, `Must be at most ${maxLen} characters`)
    .refine(
      (v) => !containsUnsafeMarkup(v),
      "HTML tags, scripts, or unsafe URI schemes are not allowed; plain text only",
    );
}

export function isAllowedPublicHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || containsUnsafeMarkup(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("tel:")) {
    return /^tel:\+?[0-9-]{7,18}$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const publicSafeLinkSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    isAllowedPublicHref,
    "Links must use https://, https://wa.me/..., or tel: only",
  );

export const bilingualTextSchema = z.object({
  en: safePlainText(400, 1),
  kn: safePlainText(400, 1),
});

export const optionalBilingualTextSchema = z.object({
  en: safePlainText(800, 0),
  kn: safePlainText(800, 0),
});

export const landingSectionTypeSchema = z.enum([
  "hero_highlights",
  "amenities",
  "location_advantages",
  "plot_sizes",
  "faq",
  "trust_band",
  "testimonial_quote",
  "nri_process",
]);

export const landingSectionSchema = z.object({
  id: safePlainText(40, 1),
  type: landingSectionTypeSchema,
  heading: bilingualTextSchema,
  body: optionalBilingualTextSchema,
  items: z
    .array(bilingualTextSchema)
    .max(8, "Each section may have at most 8 items"),
});

export const landingPageContentSchema = z
  .object({
    themeAccent: z.enum(["emerald", "amber", "slate"]).default("emerald"),
    hero: z.object({
      eyebrow: bilingualTextSchema,
      headline: bilingualTextSchema,
      subheadline: bilingualTextSchema,
      ctaLabel: bilingualTextSchema,
      imageKey: placeholderImageKeySchema,
      ctaSecondaryHref: publicSafeLinkSchema.optional(),
    }),
    emiDefaults: z.object({
      enabled: z.boolean().default(true),
      defaultPriceInr: z.number().int().min(100_000).max(500_000_000),
      defaultDownPaymentPercent: z.number().int().min(5).max(80).default(20),
      defaultInterestRatePct: z.number().min(5).max(20).default(8.75),
      defaultTenureYears: z.number().int().min(1).max(30).default(15),
    }),
    formConfig: z.object({
      title: bilingualTextSchema,
      subtitle: optionalBilingualTextSchema,
      submitLabel: bilingualTextSchema,
      thankYouTitle: bilingualTextSchema,
      thankYouMessage: optionalBilingualTextSchema,
    }),
    kannadaReviewNote: safePlainText(200).default(
      "Needs native-speaker review before final print/external launch",
    ),
    sections: z
      .array(landingSectionSchema)
      .min(1, "At least 1 section is required")
      .max(MAX_LANDING_SECTIONS, `At most ${MAX_LANDING_SECTIONS} sections allowed`),
  })
  .refine(
    (data) =>
      Buffer.byteLength(JSON.stringify(data), "utf8") <= MAX_LANDING_CONTENT_BYTES,
    `Landing page JSON exceeds the ${MAX_LANDING_CONTENT_BYTES}-byte (64 KB) cap`,
  );

export type LandingPageContent = z.infer<typeof landingPageContentSchema>;
