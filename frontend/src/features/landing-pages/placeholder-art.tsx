import type { LandingPageContent } from "@/lib/api-client";

type PlaceholderImageKey = LandingPageContent["hero"]["imageKey"];

const ARTWORK_LABELS: Record<
  PlaceholderImageKey,
  { title: string; subtitle: string; bg1: string; bg2: string; accent: string }
> = {
  "hero-plotted-layout": {
    title: "Master-Planned Plotted Avenue",
    subtitle: "Demarcated 30x40 & 40x60 Blocks • Underground Utilities",
    bg1: "#143326",
    bg2: "#24543e",
    accent: "#d4af37",
  },
  "hero-farm-land": {
    title: "Managed Weekend Farm Estate",
    subtitle: "Orchard Avenues • Drip Irrigation • Perennial Greens",
    bg1: "#2e2412",
    bg2: "#54411e",
    accent: "#e2b857",
  },
  "hero-nri-investor": {
    title: "Heritage Residential Sanctuary",
    subtitle: "Expressway Corridor • Clear Legal Packet",
    bg1: "#1d2430",
    bg2: "#334155",
    accent: "#c9a456",
  },
  "clubhouse-avenue": {
    title: "Club Pavilion & Walkways",
    subtitle: "Landscaped Corner Parks & Perimeter Security",
    bg1: "#1f2e28",
    bg2: "#355145",
    accent: "#d6b365",
  },
  "green-orchard": {
    title: "Bandipur Foothills Retreat",
    subtitle: "Protected Farmland Parcels",
    bg1: "#20331b",
    bg2: "#3b5930",
    accent: "#e5c158",
  },
  "plot-masterplan": {
    title: "BIAAPA / RERA Compliant Layout Grid",
    subtitle: "40ft Main Blvd • 30ft Internal Concrete Roads",
    bg1: "#1b2b27",
    bg2: "#2a443e",
    accent: "#d8b45c",
  },
  "nri-desk": {
    title: "NRI Concierge & Video Tour",
    subtitle: "POA Assistance & Transparent Digital Booking",
    bg1: "#212129",
    bg2: "#393949",
    accent: "#d4af37",
  },
};

export function PlaceholderArt({
  imageKey,
  className,
}: {
  imageKey: PlaceholderImageKey;
  className?: string;
}) {
  const cfg = ARTWORK_LABELS[imageKey] ?? ARTWORK_LABELS["hero-plotted-layout"];

  return (
    <svg
      viewBox="0 0 640 360"
      role="img"
      aria-label={`${cfg.title} — ${cfg.subtitle}`}
      className={className ?? "h-auto w-full rounded-xl"}
    >
      <defs>
        <linearGradient id={`grad-${imageKey}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={cfg.bg1} />
          <stop offset="100%" stopColor={cfg.bg2} />
        </linearGradient>
      </defs>
      <rect width="640" height="360" rx="16" fill={`url(#grad-${imageKey})`} />
      {/* Subtle architectural plot grid */}
      <g stroke={cfg.accent} strokeOpacity="0.22" strokeWidth="1.5" fill="none">
        <rect x="36" y="36" width="568" height="288" rx="8" />
        <line x1="36" y1="180" x2="604" y2="180" />
        <line x1="220" y1="36" x2="220" y2="324" />
        <line x1="420" y1="36" x2="420" y2="324" />
        <rect x="64" y="60" width="128" height="96" rx="4" />
        <rect x="248" y="60" width="144" height="96" rx="4" />
        <rect x="448" y="60" width="128" height="96" rx="4" />
        <circle cx="512" cy="252" r="42" strokeOpacity="0.35" />
      </g>
      <text
        x="48"
        y="258"
        fill="#faf8f4"
        fontSize="22"
        fontWeight="600"
        fontFamily="system-ui, sans-serif"
      >
        {cfg.title}
      </text>
      <text
        x="48"
        y="286"
        fill={cfg.accent}
        fontSize="14"
        fontWeight="500"
        fontFamily="system-ui, sans-serif"
      >
        {cfg.subtitle}
      </text>
      <text
        x="48"
        y="314"
        fill="#d6d3cb"
        fontSize="11"
        fontFamily="system-ui, sans-serif"
      >
        Indicative architectural layout illustration
      </text>
    </svg>
  );
}
