export const RESERVED_LANDING_SLUGS = new Set<string>([
  "api",
  "admin",
  "app",
  "assets",
  "audit",
  "auth",
  "bookings",
  "campaigns",
  "checkin",
  "dashboard",
  "favicon",
  "health",
  "import",
  "integrations",
  "inventory",
  "landing-pages",
  "leads",
  "login",
  "logout",
  "lp",
  "meta",
  "new",
  "overview",
  "pipeline",
  "privacy",
  "public",
  "ready",
  "robots",
  "settings",
  "signup",
  "sitemap",
  "static",
  "terms",
  "visits",
  "webhooks",
  "whatsapp",
]);

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/;

export function normalizeLandingSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function validateLandingSlug(slug: string): {
  valid: boolean;
  reason?: string;
} {
  if (slug.length < 3 || slug.length > 60) {
    return {
      valid: false,
      reason: "Slug must be between 3 and 60 characters",
    };
  }
  if (!SLUG_REGEX.test(slug) || slug.includes("--")) {
    return {
      valid: false,
      reason:
        "Slug must contain only lowercase letters, numbers, and single hyphens (no leading/trailing hyphens)",
    };
  }
  if (RESERVED_LANDING_SLUGS.has(slug)) {
    return {
      valid: false,
      reason: `Slug "${slug}" is reserved and cannot be used`,
    };
  }
  return { valid: true };
}
