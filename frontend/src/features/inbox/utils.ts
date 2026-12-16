import type { InboxMessageItem, InboxTemplateItem } from "@/lib/api-client";

export interface PlainTextSegment {
  type: "text" | "link";
  value: string;
  href?: string;
}

const SAFE_LINK_RE = /(https?:\/\/[^\s<>"{}|\\^`[\]]+|tel:\+?[0-9-]{6,18})/gi;

/**
 * Splits plain message text into text and safe link segments (`http:`, `https:`, `tel:` only).
 * Never injects HTML or `javascript:` URIs.
 */
export function parsePlainTextWithLinks(text: string): PlainTextSegment[] {
  const segments: PlainTextSegment[] = [];
  let lastIndex = 0;
  SAFE_LINK_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = SAFE_LINK_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    segments.push({ type: "link", value: raw, href: raw });
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: "text", value: text }];
}

export function formatWindowRemaining(
  expiresAtIso: string | null,
  serverOffsetMs: number,
  nowClientMs: number = Date.now(),
): { isOpen: boolean; label: string } {
  if (!expiresAtIso) {
    return { isOpen: false, label: "No customer reply yet — template required" };
  }
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs)) {
    return { isOpen: false, label: "Window unknown" };
  }
  const serverNowMs = nowClientMs + serverOffsetMs;
  const diffSec = Math.floor((expiresMs - serverNowMs) / 1000);
  if (diffSec < 0) {
    return { isOpen: false, label: "24h window expired — template required" };
  }
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    isOpen: true,
    label: `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s left`,
  };
}

export interface DayGroupedMessages {
  dayKey: string;
  dayLabel: string;
  items: InboxMessageItem[];
}

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Kolkata",
});

const dayLabelFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export function groupMessagesByDay(
  items: InboxMessageItem[],
  serverNowIso?: string,
): DayGroupedMessages[] {
  const refDate = serverNowIso ? new Date(serverNowIso) : new Date();
  const todayKey = dayKeyFormatter.format(refDate);
  const yesterdayKey = dayKeyFormatter.format(
    new Date(refDate.getTime() - 24 * 60 * 60 * 1000),
  );

  const groups: DayGroupedMessages[] = [];
  for (const msg of items) {
    const dt = new Date(msg.createdAt);
    const key = Number.isNaN(dt.getTime()) ? "unknown" : dayKeyFormatter.format(dt);
    const label =
      key === todayKey
        ? "Today"
        : key === yesterdayKey
          ? "Yesterday"
          : dayLabelFormatter.format(dt);

    const last = groups[groups.length - 1];
    if (last && last.dayKey === key) {
      last.items.push(msg);
    } else {
      groups.push({ dayKey: key, dayLabel: label, items: [msg] });
    }
  }
  return groups;
}

export function previewRenderedTemplate(params: {
  template: InboxTemplateItem;
  variables: Record<string, string>;
  projectReraStatus: "registered" | "not_applicable" | null;
  projectReraNumber: string | null;
  projectReraDeclaration: string | null;
}): { preview: string; reraBlockedReason: string | null } {
  const { template, variables, projectReraStatus, projectReraNumber, projectReraDeclaration } = params;
  let rendered = template.body.replace(/\{\{([^}]+)\}\}/g, (_m, rawKey: string) => {
    const key = rawKey.trim();
    if (key === "rera_footer") return "{{rera_footer}}";
    if (variables[key]?.trim()) return variables[key].trim();
    if (/^\d+$/.test(key)) {
      const mappedName = template.variables[Number(key) - 1];
      if (mappedName && variables[mappedName]?.trim()) {
        return variables[mappedName].trim();
      }
    }
    return `[missing: ${key}]`;
  });

  if (projectReraStatus === "registered") {
    if (!projectReraNumber?.trim()) {
      if (template.category === "marketing" || template.isReraRequired) {
        return {
          preview: rendered.replace(/\{\{\s*rera_footer\s*\}\}/g, "[RERA number missing]"),
          reraBlockedReason:
            "Blocked: registered project is missing its RERA registration number.",
        };
      }
      rendered = rendered.replace(/\s*\{\{\s*rera_footer\s*\}\}\s*/g, " ").trim();
    } else {
      const footer = `RERA: ${projectReraNumber.trim()}`;
      if (/\{\{\s*rera_footer\s*\}\}/.test(rendered)) {
        rendered = rendered.replace(/\{\{\s*rera_footer\s*\}\}/g, footer);
      } else if (!rendered.includes(projectReraNumber.trim())) {
        rendered = `${rendered.trim()}\n\n${footer}`;
      }
    }
  } else if (projectReraStatus === "not_applicable") {
    const line = projectReraDeclaration
      ? `Not applicable (as declared by company) — ${projectReraDeclaration}`
      : "Not applicable (as declared by company)";
    rendered = rendered.replace(/\{\{\s*rera_footer\s*\}\}/g, line).trim();
  } else {
    rendered = rendered.replace(/\s*\{\{\s*rera_footer\s*\}\}\s*/g, " ").trim();
  }

  return { preview: rendered, reraBlockedReason: null };
}
