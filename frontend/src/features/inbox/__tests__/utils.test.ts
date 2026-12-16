import { describe, expect, it } from "vitest";
import {
  formatWindowRemaining,
  parsePlainTextWithLinks,
  previewRenderedTemplate,
} from "../utils";

describe("M5a Frontend Inbox Utils", () => {
  it("extracts only http, https, and tel links safely from plain text", () => {
    const segments = parsePlainTextWithLinks(
      "Visit https://royalinfra.example.com/lp/greens or call tel:+919845012345; ignore javascript:alert(1)",
    );
    const links = segments.filter((s) => s.type === "link");
    expect(links.map((l) => l.href)).toEqual([
      "https://royalinfra.example.com/lp/greens",
      "tel:+919845012345",
    ]);
  });

  it("formats live service window remaining time using server offset", () => {
    const expiresAt = "2026-12-17T10:00:00.000Z";
    const clientNow = Date.parse("2026-12-17T08:59:55.000Z");
    const openState = formatWindowRemaining(expiresAt, 0, clientNow);
    expect(openState.isOpen).toBe(true);
    expect(openState.label).toBe("01h 00m 05s left");

    const expiredState = formatWindowRemaining(
      expiresAt,
      0,
      Date.parse("2026-12-17T10:00:01.000Z"),
    );
    expect(expiredState.isOpen).toBe(false);
  });

  it("renders template preview with auto RERA footer and blocks registered projects missing RERA number", () => {
    const tpl = {
      id: "00000000-0000-4000-8000-000000000010",
      name: "Offer",
      category: "marketing" as const,
      language: "en" as const,
      body: "Hi {{1}}, plots open at {{2}}. {{rera_footer}}",
      variables: ["lead_name", "project_name"],
      isReraRequired: true,
      needsNativeReview: false,
      providerTemplateName: "offer",
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };

    const ok = previewRenderedTemplate({
      template: tpl,
      variables: { lead_name: "Priya", project_name: "Royal Greens" },
      projectReraStatus: "registered",
      projectReraNumber: "PRM/KA/RERA/DEMO/0001",
      projectReraDeclaration: null,
    });
    expect(ok.reraBlockedReason).toBeNull();
    expect(ok.preview).toContain("RERA: PRM/KA/RERA/DEMO/0001");

    const blocked = previewRenderedTemplate({
      template: tpl,
      variables: { lead_name: "Priya", project_name: "Pending Layout" },
      projectReraStatus: "registered",
      projectReraNumber: null,
      projectReraDeclaration: null,
    });
    expect(blocked.reraBlockedReason).toContain("missing its RERA registration number");
  });
});
