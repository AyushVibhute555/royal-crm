export const SCORE_METHODOLOGY_LABEL =
  "Rule-based. AI scoring arrives in Phase 2.";

export interface LeadScoreInput {
  budgetMinInr?: number | null;
  budgetMaxInr?: number | null;
  source: string;
  stage: string;
  tags?: readonly string[];
  notesText?: string | null;
  createdAt: Date;
  firstResponseAt?: Date | null;
  buyerType?: string;
}

export interface LeadScoreResult {
  score: number;
  band: "hot" | "warm" | "cold";
  reasons: string[];
  label: string;
}

const HIGH_INTENT_KEYWORDS = ["visit", "corner", "loan", "nri", "plot", "booking", "weekend"];

export function computeRuleBasedLeadScore(
  input: LeadScoreInput,
): LeadScoreResult {
  let score = 10;
  const reasons: string[] = [];

  // 1. Source quality
  if (input.source === "referral" || input.source === "linkedin") {
    score += 22;
    reasons.push(`High-intent source (${input.source})`);
  } else if (input.source === "landing_page" || input.source === "event") {
    score += 18;
    reasons.push(`Direct capture (${input.source})`);
  } else if (input.source === "google") {
    score += 15;
    reasons.push("Search intent (google)");
  } else if (input.source === "meta") {
    score += 12;
    reasons.push("Paid social (meta)");
  } else {
    score += 8;
    reasons.push(`Channel (${input.source})`);
  }

  // 2. Budget fit
  const maxBudget = input.budgetMaxInr ?? input.budgetMinInr ?? 0;
  if (maxBudget >= 7_500_000) {
    score += 24;
    reasons.push("Strong budget fit (₹75L+)");
  } else if (maxBudget >= 3_500_000) {
    score += 16;
    reasons.push("Mid-segment budget fit (₹35L+)");
  } else if (maxBudget > 0) {
    score += 8;
    reasons.push("Budget declared");
  }

  // 3. Visit / stage progression & intent keywords
  if (
    input.stage === "booked" ||
    input.stage === "negotiation" ||
    input.stage === "visited"
  ) {
    score += 28;
    reasons.push(`Late-stage progress (${input.stage})`);
  } else if (input.stage === "visit_scheduled") {
    score += 22;
    reasons.push("Site visit scheduled");
  } else if (input.stage === "qualified") {
    score += 14;
    reasons.push("Qualified requirement");
  } else if (input.stage === "contacted") {
    score += 6;
  }

  const haystack = [
    ...(input.tags ?? []),
    input.notesText ?? "",
    input.buyerType === "nri" ? "nri" : "",
  ]
    .join(" ")
    .toLowerCase();

  const matchedKeyword = HIGH_INTENT_KEYWORDS.find((kw) =>
    haystack.includes(kw),
  );
  if (matchedKeyword) {
    score += 10;
    reasons.push(`Intent signal: ${matchedKeyword}`);
  }

  // 4. Response speed
  if (input.firstResponseAt) {
    const minutes =
      (input.firstResponseAt.getTime() - input.createdAt.getTime()) / 60_000;
    if (minutes <= 15) {
      score += 14;
      reasons.push("Fast first response (<= 15m)");
    } else if (minutes <= 120) {
      score += 9;
      reasons.push("Same-session response (<= 2h)");
    } else {
      score += 4;
    }
  }

  if (input.stage === "lost") {
    score = Math.min(score, 32);
    reasons.unshift("Marked lost");
  }

  const bounded = Math.max(0, Math.min(100, Math.round(score)));
  const band: "hot" | "warm" | "cold" =
    bounded >= 70 ? "hot" : bounded >= 45 ? "warm" : "cold";

  return {
    score: bounded,
    band,
    reasons: reasons.slice(0, 4),
    label: SCORE_METHODOLOGY_LABEL,
  };
}
