import type {
  AutomationConditions,
  ConditionCheckResult,
  ConditionEvaluationOutput,
  WorkingHoursSetting,
} from "./types.js";

export const DEFAULT_WORKING_HOURS_IST: WorkingHoursSetting = {
  start: "09:30",
  end: "19:00",
  days: [1, 2, 3, 4, 5, 6],
};

const WEEKDAY_TO_ISO: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function parseHHMM(raw: string): number {
  const parts = raw.split(":");
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/**
 * Evaluates whether `now` falls inside the configured `Asia/Kolkata` working hours.
 * `days` uses ISO weekday numbering (1 = Mon .. 7 = Sun).
 */
export function matchesWorkingHoursIst(
  now: Date,
  config: WorkingHoursSetting = DEFAULT_WORKING_HOURS_IST,
): { matched: boolean; istSummary: string } {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekdayLabel = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");

  const isoDay = WEEKDAY_TO_ISO[weekdayLabel] ?? 1;
  const totalMinutes = (hour % 24) * 60 + minute;
  const startMin = parseHHMM(config.start);
  const endMin = parseHHMM(config.end);

  const dayOk = config.days.includes(isoDay);
  const timeOk = totalMinutes >= startMin && totalMinutes <= endMin;
  const hh = String(hour % 24).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");

  return {
    matched: dayOk && timeOk,
    istSummary: `${weekdayLabel} ${hh}:${mm} IST`,
  };
}

/**
 * Deterministic case-insensitive keyword matching for rule-based intent tagging
 * (zero AI calls).
 */
export function extractIntentKeywordMatches(
  text: string | null | undefined,
  keywords: readonly string[] | undefined,
): string[] {
  if (!text || !keywords || keywords.length === 0) return [];
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const kw of keywords) {
    const clean = kw.trim().toLowerCase();
    if (clean && lower.includes(clean)) {
      hits.push(kw.trim());
    }
  }
  return hits;
}

export interface LeadConditionSubject {
  source: string;
  projectId: string | null;
  preferredLanguage: string;
  locality: string | null;
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  stage: string;
  tags: string[];
  ownerId: string | null;
}

export function evaluateRuleConditions(params: {
  conditions: AutomationConditions;
  lead?: LeadConditionSubject | null;
  messageBody?: string | null;
  now?: Date;
  workingHours?: WorkingHoursSetting;
}): ConditionEvaluationOutput {
  const { conditions, lead, messageBody } = params;
  const now = params.now ?? new Date();
  const checks: ConditionCheckResult[] = [];
  let matchedKeywords: string[] = [];

  if (conditions.workingHoursOnly) {
    const wh = matchesWorkingHoursIst(
      now,
      params.workingHours ?? DEFAULT_WORKING_HOURS_IST,
    );
    checks.push({
      key: "workingHoursOnly",
      passed: wh.matched,
      detail: wh.matched
        ? `${wh.istSummary} is within working hours`
        : `${wh.istSummary} is outside configured working hours`,
    });
  }

  if (conditions.keywords && conditions.keywords.length > 0) {
    matchedKeywords = extractIntentKeywordMatches(messageBody, conditions.keywords);
    checks.push({
      key: "keywords",
      passed: matchedKeywords.length > 0,
      detail:
        matchedKeywords.length > 0
          ? `Matched keywords: ${matchedKeywords.join(", ")}`
          : `No keywords matched (${conditions.keywords.join(", ")})`,
    });
  }

  if (lead) {
    if (conditions.source) {
      const passed = lead.source === conditions.source;
      checks.push({
        key: "source",
        passed,
        detail: `lead.source=${lead.source} (expected ${conditions.source})`,
      });
    }

    if (conditions.sources && conditions.sources.length > 0) {
      const passed = conditions.sources.includes(lead.source);
      checks.push({
        key: "sources",
        passed,
        detail: `lead.source=${lead.source} in [${conditions.sources.join(",")}]`,
      });
    }

    if (conditions.projectId) {
      const passed = lead.projectId === conditions.projectId;
      checks.push({
        key: "projectId",
        passed,
        detail: `lead.projectId=${lead.projectId ?? "none"}`,
      });
    }

    if (conditions.preferredLanguage) {
      const passed = lead.preferredLanguage === conditions.preferredLanguage;
      checks.push({
        key: "preferredLanguage",
        passed,
        detail: `lead.preferredLanguage=${lead.preferredLanguage} (expected ${conditions.preferredLanguage})`,
      });
    }

    if (conditions.locality) {
      const target = conditions.locality.toLowerCase();
      const actual = (lead.locality ?? "").toLowerCase();
      const passed = actual.includes(target);
      checks.push({
        key: "locality",
        passed,
        detail: `lead.locality="${lead.locality ?? ""}" matches "${conditions.locality}"`,
      });
    }

    if (conditions.budgetMinInr !== undefined) {
      const maxBudget = lead.budgetMaxInr ?? lead.budgetMinInr ?? 0;
      const passed = maxBudget >= conditions.budgetMinInr;
      checks.push({
        key: "budgetMinInr",
        passed,
        detail: `lead budget=${maxBudget} >= ${conditions.budgetMinInr}`,
      });
    }

    if (conditions.stage) {
      const passed = lead.stage === conditions.stage;
      checks.push({
        key: "stage",
        passed,
        detail: `lead.stage=${lead.stage} (expected ${conditions.stage})`,
      });
    }

    if (conditions.tagsAny && conditions.tagsAny.length > 0) {
      const lowerTags = new Set(lead.tags.map((t) => t.toLowerCase()));
      const hit = conditions.tagsAny.some((t) => lowerTags.has(t.toLowerCase()));
      checks.push({
        key: "tagsAny",
        passed: hit,
        detail: `lead tags matched any of [${conditions.tagsAny.join(",")}]`,
      });
    }

    if (conditions.unassignedOnly) {
      const passed = lead.ownerId === null;
      checks.push({
        key: "unassignedOnly",
        passed,
        detail: passed ? "Lead is unassigned" : "Lead already has an assigned owner",
      });
    }
  }

  return {
    matched: checks.every((c) => c.passed),
    matchedKeywords,
    checks,
  };
}
