import type { LandingPageContent } from "../landing-pages/content-schema.js";

function sanitizePlainText(input: string, maxLen: number): string {
  const cleaned = Array.from(input, (ch) => {
    const code = ch.charCodeAt(0);
    if (code < 32 || code === 127) return " ";
    if (ch === "<" || ch === ">") return "";
    return ch;
  }).join("");
  return cleaned.trim().slice(0, maxLen);
}

export function buildEventSlugBase(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const base = cleaned.length >= 3 ? cleaned : `event-${cleaned || "showcase"}`;
  return `evt-${base}`.slice(0, 56);
}

export function buildEventLandingContent(params: {
  title: string;
  venue: string;
  city: string;
  startsAt: Date;
  projectName: string | null;
}): LandingPageContent {
  const safeTitle = sanitizePlainText(params.title, 120) || "Property Showcase Event";
  const safeVenue = sanitizePlainText(params.venue, 120) || "Royal Infra Experience Centre";
  const safeCity = sanitizePlainText(params.city, 80) || "Bengaluru";
  const safeProject = sanitizePlainText(params.projectName ?? "", 100) || "Royal Infra Estates";

  const dateLabel = params.startsAt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return {
    themeAccent: "emerald",
    hero: {
      eyebrow: {
        en: `${safeCity} Investor Showcase · ${dateLabel}`,
        kn: `${safeCity} ಹೂಡಿಕೆ ಪ್ರದರ್ಶನ · ${dateLabel}`,
      },
      headline: {
        en: safeTitle,
        kn: `${safeTitle} (ಕನ್ನಡ ಅನುವಾದ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ)`,
      },
      subheadline: {
        en: `Join Royal Infra Realty at ${safeVenue}, ${safeCity} to explore ${safeProject} plot availability, RERA disclosures, and guided site visit slots.`,
        kn: `${safeVenue}, ${safeCity} ನಲ್ಲಿ ${safeProject} ನಿವೇಶನ ಮಾಹಿತಿ ಹಾಗೂ ಸೈಟ್ ವಿಸಿಟ್ ವಿವರಗಳನ್ನು ಪಡೆಯಿರಿ.`,
      },
      ctaLabel: {
        en: "Reserve Event Pass",
        kn: "ಕಾರ್ಯಕ್ರಮ ಪಾಸ್ ಕಾಯ್ದಿರಿಸಿ",
      },
      imageKey: "hero-plotted-layout",
    },
    emiDefaults: {
      enabled: true,
      defaultPriceInr: 4_800_000,
      defaultDownPaymentPercent: 20,
      defaultInterestRatePct: 8.75,
      defaultTenureYears: 15,
    },
    formConfig: {
      title: {
        en: `Register for ${safeTitle}`,
        kn: "ಕಾರ್ಯಕ್ರಮ ನೋಂದಣಿ",
      },
      subtitle: {
        en: `Venue: ${safeVenue}, ${safeCity} (${dateLabel})`,
        kn: `ಸ್ಥಳ: ${safeVenue}, ${safeCity} (${dateLabel})`,
      },
      submitLabel: {
        en: "Confirm Registration",
        kn: "ನೋಂದಣಿ ದೃಢೀಕರಿಸಿ",
      },
      thankYouTitle: {
        en: "Your Event Enquiry Is Recorded",
        kn: "ನಿಮ್ಮ ನೋಂದಣಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ",
      },
      thankYouMessage: {
        en: "Our relationship manager will share your QR pass details and venue directions shortly.",
        kn: "ನಮ್ಮ ತಂಡವು ಶೀಘ್ರದಲ್ಲೇ QR ಪಾಸ್ ಮತ್ತು ಸ್ಥಳದ ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳುತ್ತದೆ.",
      },
    },
    kannadaReviewNote: "Needs native-speaker review before final print/external launch",
    sections: [
      {
        id: "event-highlights",
        type: "hero_highlights",
        heading: {
          en: "What You Will Experience",
          kn: "ಕಾರ್ಯಕ್ರಮದ ಮುಖ್ಯಾಂಶಗಳು",
        },
        body: {
          en: `One-on-one project walkthroughs for ${safeProject}, layout plans, and weekend chauffeur site visit scheduling.`,
          kn: `${safeProject} ಲೇಔಟ್ ವಿವರಗಳು ಮತ್ತು ಸೈಟ್ ವಿಸಿಟ್ ಬುಕಿಂಗ್ ಸೌಲಭ್ಯ.`,
        },
        items: [
          {
            en: `Venue: ${safeVenue}, ${safeCity}`,
            kn: `ಸ್ಥಳ: ${safeVenue}, ${safeCity}`,
          },
          {
            en: "Transparent plot dimensions in sq ft, guntas & acres",
            kn: "ಚದರ ಅಡಿ, ಗುಂಟೆ ಮತ್ತು ಎಕರೆ ಅಳತೆಯ ಸಂಪೂರ್ಣ ಮಾಹಿತಿ",
          },
          {
            en: "Direct booking desk with editable phased payment schedules",
            kn: "ನೇರ ಬುಕಿಂಗ್ ಮತ್ತು ಹಂತ ಹಂತದ ಪಾವತಿ ಯೋಜನೆಗಳು",
          },
        ],
      },
    ],
  };
}
