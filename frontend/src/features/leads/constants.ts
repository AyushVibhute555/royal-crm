export const SCORE_METHODOLOGY_LABEL =
  "Rule-based. AI scoring arrives in Phase 2.";

export const LEAD_STAGES = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "qualified", label: "Qualified" },
  { value: "visit_scheduled", label: "Visit scheduled" },
  { value: "visited", label: "Visited" },
  { value: "negotiation", label: "Negotiation" },
  { value: "booked", label: "Booked" },
  { value: "lost", label: "Lost" },
] as const;

export const LEAD_SOURCES = [
  { value: "meta", label: "Meta Ads" },
  { value: "google", label: "Google Search" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "landing_page", label: "Landing Page" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "referral", label: "Referral" },
  { value: "event", label: "Site Event" },
  { value: "offline", label: "Walk-in / Offline" },
  { value: "import", label: "CSV Import" },
] as const;

export const BUYER_TYPES = [
  { value: "end_user", label: "End user" },
  { value: "investor", label: "Investor" },
  { value: "nri", label: "NRI buyer" },
  { value: "weekend_home", label: "Weekend home" },
] as const;

export const PREFERRED_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "kn", label: "Kannada" },
  { value: "hi", label: "Hindi" },
] as const;

export const LOST_REASONS = [
  { value: "budget_mismatch", label: "Budget mismatch" },
  { value: "location_mismatch", label: "Location / connectivity mismatch" },
  { value: "bought_competitor", label: "Purchased competitor layout" },
  { value: "postponed_plan", label: "Postponed buying plan" },
  { value: "not_reachable", label: "Not reachable after follow-ups" },
  { value: "invalid_enquiry", label: "Invalid / spam enquiry" },
] as const;

export const TASK_TYPES = [
  { value: "call", label: "Phone call" },
  { value: "whatsapp_followup", label: "WhatsApp follow-up" },
  { value: "site_visit_prep", label: "Site visit prep" },
  { value: "document_collection", label: "Document collection" },
  { value: "other", label: "Other follow-up" },
] as const;

export const LEAD_COLUMN_CATALOG = [
  { id: "fullName", label: "Lead" },
  { id: "contact", label: "Contact" },
  { id: "stage", label: "Stage" },
  { id: "score", label: "Score" },
  { id: "source", label: "Source" },
  { id: "project", label: "Project" },
  { id: "locality", label: "Locality" },
  { id: "budget", label: "Budget" },
  { id: "owner", label: "Advisor" },
  { id: "tags", label: "Tags" },
  { id: "lastActivity", label: "Last activity" },
] as const;

export const DEFAULT_VISIBLE_COLUMNS: string[] = [
  "fullName",
  "contact",
  "stage",
  "score",
  "source",
  "project",
  "budget",
  "owner",
  "lastActivity",
];

export function formatStageLabel(stage: string): string {
  return LEAD_STAGES.find((s) => s.value === stage)?.label ?? stage;
}

export function formatSourceLabel(source: string): string {
  return LEAD_SOURCES.find((s) => s.value === source)?.label ?? source;
}

export function getStageBadgeVariant(
  stage: string,
): "default" | "secondary" | "accent" | "outline" | "success" | "warning" | "destructive" {
  switch (stage) {
    case "booked":
      return "success";
    case "visit_scheduled":
    case "visited":
    case "negotiation":
      return "accent";
    case "qualified":
    case "contacted":
      return "secondary";
    case "lost":
      return "destructive";
    default:
      return "outline";
  }
}

export function getScoreBandVariant(
  band: string,
): "destructive" | "warning" | "outline" {
  if (band === "hot") return "destructive";
  if (band === "warm") return "warning";
  return "outline";
}
