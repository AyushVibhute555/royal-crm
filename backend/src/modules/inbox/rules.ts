import {
  canReplyToEnquiry,
  canSendOutboundMarketing,
  type ConsentPurposeValue,
  type ConsentStatusValue,
} from "../governance/consent.js";
import { formatReraLineText } from "../documents/view-models.js";

export const SERVICE_WINDOW_HOURS = 24;
export const SERVICE_WINDOW_MS = SERVICE_WINDOW_HOURS * 60 * 60 * 1000;
export const MAX_TEMPLATE_BODY_LENGTH = 1024;
export const MAX_FREE_TEXT_LENGTH = 4096;

export class InboxRuleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "InboxRuleError";
  }
}

export interface ServiceWindowState {
  hasInbound: boolean;
  isOpen: boolean;
  expiresAt: string | null;
  remainingSeconds: number;
}

/**
 * Checks whether a conversation is within the 24-hour customer-care window
 * (`0 <= now - lastInboundAt <= 24h`: 23:59:59 and 24:00:00 are open; 24:00:01 is expired).
 */
export function evaluateServiceWindow(
  lastInboundAt: Date | null | undefined,
  now: Date = new Date(),
): ServiceWindowState {
  if (!lastInboundAt) {
    return {
      hasInbound: false,
      isOpen: false,
      expiresAt: null,
      remainingSeconds: 0,
    };
  }
  const elapsedMs = now.getTime() - lastInboundAt.getTime();
  const expiresAtMs = lastInboundAt.getTime() + SERVICE_WINDOW_MS;
  const isOpen = elapsedMs >= 0 && elapsedMs <= SERVICE_WINDOW_MS;
  const remainingSeconds = isOpen
    ? Math.max(0, Math.floor((expiresAtMs - now.getTime()) / 1000))
    : 0;

  return {
    hasInbound: true,
    isOpen,
    expiresAt: new Date(expiresAtMs).toISOString(),
    remainingSeconds,
  };
}

/**
 * Normalizes plain-text message content, strips unsafe control characters while
 * preserving newlines/tabs, and enforces length caps.
 */
export function sanitizePlainMessageText(
  raw: string,
  maxLength: number = MAX_FREE_TEXT_LENGTH,
): string {
  const normalized = raw
    .replace(/\r\n/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .trim();

  if (!normalized) {
    throw new InboxRuleError(
      "MESSAGE_EMPTY",
      "Message body cannot be empty.",
      400,
    );
  }
  if (normalized.length > maxLength) {
    throw new InboxRuleError(
      "MESSAGE_TOO_LONG",
      `Message body exceeds the ${maxLength.toLocaleString("en-IN")}-character limit.`,
      400,
    );
  }
  return normalized;
}

/**
 * Substitutes `{{variable}}` and positional `{{1}}` placeholders in a template body.
 * Throws explicitly if any required variable is missing or blank, and caps length at 1,024 chars.
 * Leaves `{{rera_footer}}` intact for `applyTemplateReraFooter()`.
 */
export function renderTemplateBody(params: {
  templateBody: string;
  requiredVariables?: readonly string[];
  variables: Record<string, string | number | null | undefined>;
}): { body: string; resolvedVariables: Record<string, string> } {
  const { templateBody, requiredVariables = [], variables } = params;
  const resolved: Record<string, string> = {};
  const missing: string[] = [];

  const lookupVariable = (token: string): string | null => {
    const cleanToken = token.trim();
    const direct = variables[cleanToken];
    if (direct !== undefined && direct !== null && String(direct).trim()) {
      return String(direct).trim();
    }
    if (/^\d+$/.test(cleanToken)) {
      const idx = Number(cleanToken) - 1;
      const mappedName = requiredVariables[idx];
      if (mappedName) {
        const mappedVal = variables[mappedName];
        if (
          mappedVal !== undefined &&
          mappedVal !== null &&
          String(mappedVal).trim()
        ) {
          return String(mappedVal).trim();
        }
      }
    }
    return null;
  };

  const replaced = templateBody.replace(/\{\{([^}]+)\}\}/g, (_match, rawKey: string) => {
    const key = rawKey.trim();
    if (key === "rera_footer") {
      return "{{rera_footer}}";
    }
    const val = lookupVariable(key);
    if (val === null) {
      missing.push(key);
      return "";
    }
    const cleanVal = val
      .replace(/\r\n/g, " ")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .trim();
    resolved[key] = cleanVal;
    return cleanVal;
  });

  if (missing.length > 0) {
    const uniqueMissing = Array.from(new Set(missing));
    throw new InboxRuleError(
      "MISSING_TEMPLATE_VARIABLE",
      `Missing template variable(s): ${uniqueMissing.join(", ")}.`,
      400,
    );
  }

  const sanitized = sanitizePlainMessageText(replaced, MAX_TEMPLATE_BODY_LENGTH);
  return { body: sanitized, resolvedVariables: resolved };
}

export interface ProjectReraContext {
  reraStatus: "registered" | "not_applicable";
  reraNumber: string | null;
  reraDeclaration: string | null;
}

/**
 * Enforces RERA guard on templates and automatically appends the RERA footer
 * whenever a template targets a RERA-registered project.
 */
export function applyTemplateReraFooter(params: {
  body: string;
  category: "marketing" | "utility" | "authentication";
  isReraRequired: boolean;
  project: ProjectReraContext | null;
}): { body: string; reraFooterText: string | null } {
  const { body, category, isReraRequired, project } = params;

  if (project?.reraStatus === "registered") {
    const reraNum = project.reraNumber?.trim() || null;
    if (!reraNum) {
      if (category === "marketing" || isReraRequired) {
        throw new InboxRuleError(
          "RERA_NUMBER_MISSING",
          "Blocked: RERA-registered project has no RERA registration number. Add the RERA number in Inventory before sending marketing templates.",
          400,
        );
      }
      const stripped = body.replace(/\s*\{\{rera_footer\}\}\s*/g, " ").trim();
      return {
        body: sanitizePlainMessageText(stripped, MAX_TEMPLATE_BODY_LENGTH),
        reraFooterText: null,
      };
    }

    const reraFooterText = `RERA: ${reraNum}`;
    let withFooter: string;
    if (/\{\{\s*rera_footer\s*\}\}/.test(body)) {
      withFooter = body.replace(/\{\{\s*rera_footer\s*\}\}/g, reraFooterText);
    } else if (body.includes(reraNum)) {
      withFooter = body;
    } else {
      withFooter = `${body.trim()}\n\n${reraFooterText}`;
    }

    return {
      body: sanitizePlainMessageText(withFooter, MAX_TEMPLATE_BODY_LENGTH),
      reraFooterText,
    };
  }

  if (project?.reraStatus === "not_applicable") {
    const reraLine = formatReraLineText(
      "not_applicable",
      null,
      project.reraDeclaration,
    );
    const replaced = body
      .replace(/\{\{\s*rera_footer\s*\}\}/g, reraLine)
      .trim();
    return {
      body: sanitizePlainMessageText(replaced, MAX_TEMPLATE_BODY_LENGTH),
      reraFooterText: /\{\{\s*rera_footer\s*\}\}/.test(body) ? reraLine : null,
    };
  }

  const stripped = body.replace(/\s*\{\{\s*rera_footer\s*\}\}\s*/g, " ").trim();
  return {
    body: sanitizePlainMessageText(stripped, MAX_TEMPLATE_BODY_LENGTH),
    reraFooterText: null,
  };
}

export interface ConsentRecordInput {
  purpose: ConsentPurposeValue;
  status: ConsentStatusValue;
}

export interface ConsentGateEvaluation {
  allowed: boolean;
  code: string | null;
  reason: string | null;
  effectiveStatus: ConsentStatusValue;
}

/**
 * Evaluates outbound messaging permission from latest consent records (ordered newest-first):
 * - Marketing templates strictly require `marketing_updates` + `granted`.
 * - Utility/enquiry messages accept `enquiry_contact` or `marketing_updates` + `granted`.
 * - `legacy_unverified` and `revoked` are refused with a user-visible explanation.
 */
export function evaluateConsentForMessage(params: {
  messageKind: "text" | "template";
  templateCategory?: "marketing" | "utility" | "authentication" | null;
  consents: readonly ConsentRecordInput[];
}): ConsentGateEvaluation {
  const { messageKind, templateCategory, consents } = params;

  const latestMarketing = consents.find((c) => c.purpose === "marketing_updates");
  const latestEnquiry = consents.find((c) => c.purpose === "enquiry_contact");
  const latestOverall = consents[0];

  const isMarketingSend =
    messageKind === "template" && templateCategory === "marketing";

  if (isMarketingSend) {
    if (
      latestMarketing &&
      canSendOutboundMarketing({
        status: latestMarketing.status,
        purpose: latestMarketing.purpose,
      })
    ) {
      return {
        allowed: true,
        code: null,
        reason: null,
        effectiveStatus: "granted",
      };
    }

    const status = latestMarketing?.status ?? latestEnquiry?.status ?? "missing";
    if (status === "revoked") {
      return {
        allowed: false,
        code: "CONSENT_REVOKED",
        reason:
          "Blocked: contact revoked WhatsApp/marketing consent.",
        effectiveStatus: "revoked",
      };
    }
    if (status === "legacy_unverified") {
      return {
        allowed: false,
        code: "CONSENT_LEGACY_UNVERIFIED",
        reason:
          "Blocked: legacy unverified contact cannot receive marketing templates without granted opt-in.",
        effectiveStatus: "legacy_unverified",
      };
    }
    return {
      allowed: false,
      code: "CONSENT_MARKETING_REQUIRED",
      reason:
        "Blocked: marketing templates require explicit granted marketing_updates opt-in (contact only opted into enquiry replies or has no consent record).",
      effectiveStatus: status,
    };
  }

  // Free text or utility/authentication template
  if (
    (latestEnquiry &&
      canReplyToEnquiry({
        status: latestEnquiry.status,
        purpose: latestEnquiry.purpose,
      })) ||
    (latestMarketing &&
      canReplyToEnquiry({
        status: latestMarketing.status,
        purpose: latestMarketing.purpose,
      }))
  ) {
    return {
      allowed: true,
      code: null,
      reason: null,
      effectiveStatus: "granted",
    };
  }

  const effectiveStatus = latestOverall?.status ?? "missing";
  if (effectiveStatus === "revoked") {
    return {
      allowed: false,
      code: "CONSENT_REVOKED",
      reason: "Blocked: contact consent has been revoked.",
      effectiveStatus: "revoked",
    };
  }
  if (effectiveStatus === "legacy_unverified") {
    return {
      allowed: false,
      code: "CONSENT_LEGACY_UNVERIFIED",
      reason:
        "Blocked: consent status is legacy_unverified. Capture explicit enquiry or marketing consent before messaging.",
      effectiveStatus: "legacy_unverified",
    };
  }
  return {
    allowed: false,
    code: "CONSENT_ENQUIRY_REQUIRED",
    reason:
      "Blocked: no granted enquiry_contact or marketing_updates consent found for this contact.",
    effectiveStatus: "missing",
  };
}

export function assertDemoContactNotDispatchedLive(params: {
  isDemoSeed: boolean;
  adapterMode: "live" | "simulated" | "not_connected";
}): void {
  if (params.adapterMode === "live" && params.isDemoSeed) {
    throw new InboxRuleError(
      "DEMO_CONTACT_LIVE_BLOCKED",
      "Contacts flagged is_demo_seed=true must never receive live outbound messages.",
      403,
    );
  }
}
