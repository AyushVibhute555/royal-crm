import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";
import {
  applyTemplateReraFooter,
  assertDemoContactNotDispatchedLive,
  evaluateConsentForMessage,
  evaluateServiceWindow,
  InboxRuleError,
  MAX_FREE_TEXT_LENGTH,
  MAX_TEMPLATE_BODY_LENGTH,
  renderTemplateBody,
  sanitizePlainMessageText,
} from "../src/modules/inbox/rules.js";
import { serializeInboxContactForRole } from "../src/modules/inbox/serializers.js";

describe("M5a Unit: Inbox 24h Service Window, Templates, RERA Footer, Consent & Masking", () => {
  it("enforces 24h service window exact boundaries (23:59:59 open, 24:00:00 open, 24:00:01 expired, null closed)", () => {
    const lastInbound = new Date("2026-12-16T10:00:00.000Z");

    const before = new Date("2026-12-17T09:59:59.000Z"); // 23:59:59
    const wBefore = evaluateServiceWindow(lastInbound, before);
    expect(wBefore.hasInbound).toBe(true);
    expect(wBefore.isOpen).toBe(true);
    expect(wBefore.remainingSeconds).toBe(1);

    const exact = new Date("2026-12-17T10:00:00.000Z"); // 24:00:00
    const wExact = evaluateServiceWindow(lastInbound, exact);
    expect(wExact.isOpen).toBe(true);
    expect(wExact.remainingSeconds).toBe(0);

    const after = new Date("2026-12-17T10:00:01.000Z"); // 24:00:01
    const wAfter = evaluateServiceWindow(lastInbound, after);
    expect(wAfter.hasInbound).toBe(true);
    expect(wAfter.isOpen).toBe(false);
    expect(wAfter.remainingSeconds).toBe(0);

    const noInbound = evaluateServiceWindow(null, exact);
    expect(noInbound.hasInbound).toBe(false);
    expect(noInbound.isOpen).toBe(false);
  });

  it("substitutes template variables, rejects missing vars, and enforces 1,024 / 4,096 length caps", () => {
    const rendered = renderTemplateBody({
      templateBody: "Namaste {{1}}, welcome to {{2}}!",
      requiredVariables: ["lead_name", "project_name"],
      variables: { lead_name: "Ananya", project_name: "Royal Greens" },
    });
    expect(rendered.body).toBe("Namaste Ananya, welcome to Royal Greens!");
    expect(rendered.resolvedVariables).toEqual({
      "1": "Ananya",
      "2": "Royal Greens",
    });

    expect(() =>
      renderTemplateBody({
        templateBody: "Namaste {{1}}, welcome to {{2}}!",
        requiredVariables: ["lead_name", "project_name"],
        variables: { lead_name: "Ananya" },
      }),
    ).toThrow(/Missing template variable\(s\): 2/);

    expect(() =>
      renderTemplateBody({
        templateBody: "{{lead_name}}",
        variables: { lead_name: "A".repeat(MAX_TEMPLATE_BODY_LENGTH + 1) },
      }),
    ).toThrow(InboxRuleError);

    expect(() =>
      sanitizePlainMessageText("B".repeat(MAX_FREE_TEXT_LENGTH + 1), MAX_FREE_TEXT_LENGTH),
    ).toThrow(/4,096/);
  });

  it("enforces RERA footer auto-append and blocks marketing templates missing RERA number on registered projects", () => {
    const registeredWithNo = {
      reraStatus: "registered" as const,
      reraNumber: "PRM/KA/RERA/DEMO/0001",
      reraDeclaration: null,
    };

    const withAutoAppend = applyTemplateReraFooter({
      body: "Hi Ananya, weekend visits are open.",
      category: "marketing",
      isReraRequired: true,
      project: registeredWithNo,
    });
    expect(withAutoAppend.body).toContain("RERA: PRM/KA/RERA/DEMO/0001");

    const withPlaceholder = applyTemplateReraFooter({
      body: "Hi Ananya, brochure attached. {{rera_footer}}",
      category: "utility",
      isReraRequired: true,
      project: registeredWithNo,
    });
    expect(withPlaceholder.body).toBe(
      "Hi Ananya, brochure attached. RERA: PRM/KA/RERA/DEMO/0001",
    );

    expect(() =>
      applyTemplateReraFooter({
        body: "Weekend offer",
        category: "marketing",
        isReraRequired: true,
        project: {
          reraStatus: "registered",
          reraNumber: null,
          reraDeclaration: null,
        },
      }),
    ).toThrow(/no RERA registration number/i);
  });

  it("enforces consent matrix across marketing, utility, legacy_unverified & revoked", () => {
    // Marketing strictly requires marketing_updates + granted
    expect(
      evaluateConsentForMessage({
        messageKind: "template",
        templateCategory: "marketing",
        consents: [{ purpose: "enquiry_contact", status: "granted" }],
      }).allowed,
    ).toBe(false);

    expect(
      evaluateConsentForMessage({
        messageKind: "template",
        templateCategory: "marketing",
        consents: [
          { purpose: "marketing_updates", status: "granted" },
          { purpose: "enquiry_contact", status: "granted" },
        ],
      }).allowed,
    ).toBe(true);

    // legacy_unverified and revoked blocked for all outbound messages
    expect(
      evaluateConsentForMessage({
        messageKind: "template",
        templateCategory: "utility",
        consents: [{ purpose: "enquiry_contact", status: "legacy_unverified" }],
      }).code,
    ).toBe("CONSENT_LEGACY_UNVERIFIED");

    expect(
      evaluateConsentForMessage({
        messageKind: "text",
        consents: [{ purpose: "enquiry_contact", status: "revoked" }],
      }).code,
    ).toBe("CONSENT_REVOKED");

    // Utility and text accept granted enquiry_contact
    expect(
      evaluateConsentForMessage({
        messageKind: "text",
        consents: [{ purpose: "enquiry_contact", status: "granted" }],
      }).allowed,
    ).toBe(true);
  });

  it("masks phone & email in Inbox contact serializer for agents only", () => {
    const raw = {
      id: "00000000-0000-4000-8000-000000000001",
      fullName: "Kiran Rao",
      phone: "+919845012210",
      email: "kiran.rao@example.com",
      isDemoSeed: true,
    };

    const forAgent = serializeInboxContactForRole(raw, "agent");
    expect(forAgent.isMasked).toBe(true);
    expect(forAgent.phone).not.toContain("9845012210");
    expect(forAgent.email).not.toContain("kiran.rao");

    const forOwner = serializeInboxContactForRole(raw, "owner_admin");
    expect(forOwner.isMasked).toBe(false);
    expect(forOwner.phone).toBe("+919845012210");
    expect(forOwner.email).toBe("kiran.rao@example.com");
  });

  it("blocks live dispatch to is_demo_seed contacts and requires live credentials when WHATSAPP_MODE=live", () => {
    expect(() =>
      assertDemoContactNotDispatchedLive({
        isDemoSeed: true,
        adapterMode: "live",
      }),
    ).toThrow(/is_demo_seed/);

    expect(() =>
      parseEnv({
        DATABASE_URL: "postgresql://user:pass@localhost:5432/royalcrm",
        BETTER_AUTH_SECRET: "a-very-secure-secret-key-at-least-16-chars",
        PUBLIC_FORM_SECRET: "test-public-form-secret-at-least-16-chars",
        WEBHOOKS_ENABLED: "false",
        WHATSAPP_MODE: "live",
      }),
    ).toThrow(/WHATSAPP_MODE=live requires/);
  });
});
