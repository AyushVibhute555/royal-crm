"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Calculator, CheckCircle2, Globe, MessageCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { PublicLandingRenderResponse } from "@/lib/api-client";
import { formatINR, formatIndianCompact } from "@/lib/format";
import { computeIndicativeEmi } from "./emi";
import { PlaceholderArt } from "./placeholder-art";

type DisplayLang = "en" | "kn";

interface PublicLandingRendererProps {
  data: PublicLandingRenderResponse;
}

export function PublicLandingRenderer({ data }: PublicLandingRendererProps) {
  const router = useRouter();
  const initialLang: DisplayLang = data.defaultLanguage === "kn" ? "kn" : "en";
  const [lang, setLang] = useState<DisplayLang>(initialLang);

  // EMI interactive controls
  const [priceInr, setPriceInr] = useState<number>(
    data.content.emiDefaults.defaultPriceInr,
  );
  const [downPct, setDownPct] = useState<number>(
    data.content.emiDefaults.defaultDownPaymentPercent,
  );
  const [ratePct, setRatePct] = useState<number>(
    data.content.emiDefaults.defaultInterestRatePct,
  );
  const [tenureYears, setTenureYears] = useState<number>(
    data.content.emiDefaults.defaultTenureYears,
  );

  // Lead form state (all consent checkboxes unticked by default)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [note, setNote] = useState("");
  const [consentEnquiry, setConsentEnquiry] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [honeypotWebsite, setHoneypotWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewSuccessMsg, setPreviewSuccessMsg] = useState<string | null>(null);

  // Anti-abuse token & timing
  const formTokenRef = useRef<string | null>(null);
  const tokenIssuedAtRef = useRef<number>(0);
  const viewTrackedRef = useRef<boolean>(false);

  const fetchFreshToken = async (): Promise<{
    token: string;
    minSubmitDelayMs: number;
  } | null> => {
    try {
      const res = await fetch(`/api/public/landing-pages/${data.slug}/token`, {
        method: "POST",
        cache: "no-store",
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        token: string;
        minSubmitDelayMs: number;
      };
      formTokenRef.current = json.token;
      tokenIssuedAtRef.current = Date.now();
      return json;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (data.isPreview) return;
    let cancelled = false;
    fetch(`/api/public/landing-pages/${data.slug}/token`, {
      method: "POST",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { token: string } | null) => {
        if (!cancelled && json?.token) {
          formTokenRef.current = json.token;
          tokenIssuedAtRef.current = Date.now();
        }
      })
      .catch(() => {});

    if (!viewTrackedRef.current) {
      viewTrackedRef.current = true;
      fetch(`/api/public/landing-pages/${data.slug}/view`, {
        method: "POST",
      }).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [data.slug, data.isPreview]);

  const emi = useMemo(
    () =>
      computeIndicativeEmi({
        priceInr,
        downPaymentPercent: downPct,
        annualRatePct: ratePct,
        tenureYears,
      }),
    [priceInr, downPct, ratePct, tenureYears],
  );

  const t = (pair: { en: string; kn: string }) =>
    lang === "kn" ? pair.kn : pair.en;

  const accentBg =
    data.content.themeAccent === "amber"
      ? "bg-[#92681a] hover:bg-[#7b5715] text-white"
      : data.content.themeAccent === "slate"
        ? "bg-[#1e293b] hover:bg-[#0f172a] text-white"
        : "bg-[#19533a] hover:bg-[#13422e] text-white";

  const collectAttribution = () => {
    if (typeof window === "undefined") return {};
    const sp = new URLSearchParams(window.location.search);
    return {
      utmSource: sp.get("utm_source"),
      utmMedium: sp.get("utm_medium"),
      utmCampaign: sp.get("utm_campaign"),
      utmContent: sp.get("utm_content"),
      utmTerm: sp.get("utm_term"),
      fbclid: sp.get("fbclid"),
      gclid: sp.get("gclid"),
      referrer: document.referrer || null,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setPreviewSuccessMsg(null);

    if (fullName.trim().length < 2) {
      setFormError(
        lang === "kn"
          ? "ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ"
          : "Please enter your full name.",
      );
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setFormError(
        lang === "kn"
          ? "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ"
          : "Please enter a valid 10-digit Indian or +country phone number.",
      );
      return;
    }
    if (!consentEnquiry) {
      setFormError(
        lang === "kn"
          ? "ಮುಂದುವರಿಯಲು ದಯವಿಟ್ಟು ವಿಚಾರಣಾ ಸಂಪರ್ಕ ಸಮ್ಮತಿ ಬಾಕ್ಸ್ ಅನ್ನು ಆಯ್ಕೆಮಾಡಿ."
          : "Please tick the required enquiry contact consent box to submit.",
      );
      return;
    }

    if (data.isPreview) {
      setPreviewSuccessMsg(
        "Preview mode: validation passed. Public submissions create unassigned CRM leads with consent logs.",
      );
      return;
    }

    setSubmitting(true);
    try {
      let activeToken = formTokenRef.current;
      let minDelay = 2000;
      if (!activeToken) {
        const issued = await fetchFreshToken();
        if (!issued) {
          throw new Error("Unable to initialize form security token. Please reload.");
        }
        activeToken = issued.token;
        minDelay = issued.minSubmitDelayMs;
      }

      const elapsed = Date.now() - tokenIssuedAtRef.current;
      if (elapsed < minDelay) {
        await new Promise((r) => setTimeout(r, minDelay - elapsed + 100));
      }

      const attemptPost = async (tok: string) =>
        fetch(`/api/public/landing-pages/${data.slug}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            formToken: tok,
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email.trim() || null,
            preferredLanguage: lang,
            city: city.trim() || null,
            note: note.trim() || null,
            consentEnquiry,
            consentMarketing,
            website: honeypotWebsite,
            ...collectAttribution(),
          }),
        });

      let res = await attemptPost(activeToken);
      let json = (await res.json()) as {
        ok?: boolean;
        redirectTo?: string;
        error?: { code?: string; message?: string };
      };

      // Silently refresh expired token & retry once
      if (!res.ok && json.error?.code === "FORM_TOKEN_EXPIRED") {
        const refreshed = await fetchFreshToken();
        if (refreshed) {
          await new Promise((r) =>
            setTimeout(r, refreshed.minSubmitDelayMs + 100),
          );
          res = await attemptPost(refreshed.token);
          json = (await res.json()) as typeof json;
        }
      }

      if (!res.ok) {
        throw new Error(
          json.error?.message ?? "Unable to submit your enquiry right now.",
        );
      }

      router.push(`${json.redirectTo ?? `/lp/${data.slug}/thanks`}?lang=${lang}`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to submit enquiry",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = useMemo(() => {
    if (!data.whatsappNumber) return null;
    const digits = data.whatsappNumber.replace(/\D/g, "");
    if (!digits) return null;
    const text = encodeURIComponent(
      `Hi, I viewed ${data.title} (${data.project?.name ?? "Royal Infra Realty"}) and would like the brochure & plot availability.`,
    );
    return `https://wa.me/${digits}?text=${text}`;
  }, [data.whatsappNumber, data.title, data.project?.name]);

  return (
    <div
      className={`@container min-h-screen bg-[#faf8f4] text-[#22201b] ${
        lang === "kn" ? "font-kannada" : ""
      }`}
    >
      {data.isPreview && (
        <div className="bg-[#292722] px-4 py-2 text-center text-xs font-medium text-[#f6efe0]">
          CRM Draft Preview — Live public visitors still see only the latest
          published snapshot.
        </div>
      )}

      {/* Top minimal brand + language toggle bar */}
      <header className="border-b border-[#e5e0d5] bg-white/95 sticky top-0 z-30">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-sm font-bold tracking-tight text-[#22201b]">
              Royal Infra Realty
            </div>
            {data.project && (
              <div className="text-[11px] text-[#5c574d]">
                {data.project.name} • {data.project.locality}, {data.project.city}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Language toggle"
              className="inline-flex rounded-md border border-[#dcd6c8] bg-[#faf8f4] p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`min-h-[36px] rounded px-3 py-1 font-medium transition-colors ${
                  lang === "en"
                    ? "bg-[#292722] text-white"
                    : "text-[#4a463d] hover:bg-[#eeeae0]"
                }`}
              >
                English
              </button>
              <button
                type="button"
                lang="kn"
                onClick={() => setLang("kn")}
                className={`font-kannada min-h-[36px] rounded px-3 py-1 font-medium transition-colors ${
                  lang === "kn"
                    ? "bg-[#292722] text-white"
                    : "text-[#4a463d] hover:bg-[#eeeae0]"
                }`}
              >
                ಕನ್ನಡ
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-6 sm:py-10">
        {/* Hero + Inline Lead Capture Card */}
        <section className="grid grid-cols-1 gap-8 @min-[960px]:grid-cols-12 @min-[960px]:items-start">
          <div className="space-y-5 @min-[960px]:col-span-7">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#dfd9cc] bg-[#f4efe4] px-3 py-1 text-xs font-semibold text-[#5a4518]">
              <Globe className="h-3.5 w-3.5" />
              <span>{t(data.content.hero.eyebrow)}</span>
            </div>

            <h1 className="text-2xl font-bold leading-tight tracking-tight text-[#1e1c18] sm:text-4xl">
              {t(data.content.hero.headline)}
            </h1>

            <p className="text-base leading-relaxed text-[#4f4b42]">
              {t(data.content.hero.subheadline)}
            </p>

            <PlaceholderArt imageKey={data.content.hero.imageKey} />

            {data.content.hero.ctaSecondaryHref && (
              <div className="pt-1">
                <a
                  href={data.content.hero.ctaSecondaryHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#cfc8b9] bg-white px-4 py-2 text-sm font-medium text-[#22201b] hover:bg-[#f2efe8]"
                >
                  {t(data.content.hero.ctaLabel)}
                </a>
              </div>
            )}

            {lang === "kn" && (
              <p className="text-[11px] text-[#6b665c]">
                Note: {data.content.kannadaReviewNote}
              </p>
            )}
          </div>

          {/* Enquiry Form Card */}
          <div
            id="enquiry-form"
            className="rounded-2xl border border-[#dfd9cc] bg-white p-5 shadow-sm sm:p-6 @min-[960px]:col-span-5"
          >
            <h2 className="text-lg font-bold text-[#1e1c18]">
              {t(data.content.formConfig.title)}
            </h2>
            {t(data.content.formConfig.subtitle) && (
              <p className="mt-1 text-xs text-[#5c574d]">
                {t(data.content.formConfig.subtitle)}
              </p>
            )}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-4 space-y-3.5 text-sm"
              noValidate
            >
              {/* Hidden honeypot for spam bots */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="lp-website-hp">Website</label>
                <input
                  id="lp-website-hp"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypotWebsite}
                  onChange={(e) => setHoneypotWebsite(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="lp-fullname"
                  className="block text-xs font-semibold text-[#33302a]"
                >
                  {lang === "kn" ? "ಪೂರ್ಣ ಹೆಸರು *" : "Full Name *"}
                </label>
                <input
                  id="lp-fullname"
                  type="text"
                  required
                  maxLength={120}
                  placeholder={lang === "kn" ? "ಉದಾ. ರಾಜೇಶ್ ಗೌಡ" : "e.g. Rajesh Gowda"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#d6d0c4] bg-white px-3 py-2 text-sm text-[#1e1c18] focus:border-[#92681a] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="lp-phone"
                  className="block text-xs font-semibold text-[#33302a]"
                >
                  {lang === "kn" ? "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ *" : "Mobile Number (WhatsApp / Call) *"}
                </label>
                <input
                  id="lp-phone"
                  type="tel"
                  required
                  maxLength={24}
                  placeholder="+91 98450 00000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#d6d0c4] bg-white px-3 py-2 text-sm text-[#1e1c18] focus:border-[#92681a] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="lp-email"
                    className="block text-xs font-semibold text-[#33302a]"
                  >
                    {lang === "kn" ? "ಇಮೇಲ್ (ಐಚ್ಛಿಕ)" : "Email (optional)"}
                  </label>
                  <input
                    id="lp-email"
                    type="email"
                    maxLength={160}
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#d6d0c4] bg-white px-3 py-2 text-sm text-[#1e1c18] focus:border-[#92681a] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lp-city"
                    className="block text-xs font-semibold text-[#33302a]"
                  >
                    {lang === "kn" ? "ನಗರ (ಐಚ್ಛಿಕ)" : "City (optional)"}
                  </label>
                  <input
                    id="lp-city"
                    type="text"
                    maxLength={100}
                    placeholder="Bengaluru"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#d6d0c4] bg-white px-3 py-2 text-sm text-[#1e1c18] focus:border-[#92681a] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="lp-note"
                  className="block text-xs font-semibold text-[#33302a]"
                >
                  {lang === "kn"
                    ? "ನಿವೇಶನದ ಅಳತೆ ಅಥವಾ ಪ್ರಶ್ನೆ (ಐಚ್ಛಿಕ)"
                    : "Plot size / weekend visit preference (optional)"}
                </label>
                <input
                  id="lp-note"
                  type="text"
                  maxLength={300}
                  placeholder={
                    lang === "kn"
                      ? "30x40 ನಿವೇಶನ, ಭಾನುವಾರ ಭೇಟಿ"
                      : "e.g. 30x40 east-facing plot, Sunday visit"
                  }
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-[#d6d0c4] bg-white px-3 py-2 text-sm text-[#1e1c18] focus:border-[#92681a] focus:outline-none"
                />
              </div>

              {/* Required enquiry consent checkbox (unticked by default) */}
              <label className="flex items-start gap-2.5 rounded-lg border border-[#ece7dc] bg-[#faf8f4] p-2.5 text-xs text-[#3f3b33] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentEnquiry}
                  onChange={(e) => setConsentEnquiry(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#19533a]"
                />
                <span>
                  {data.consentNotice.enquiryText}{" "}
                  <Link href="/privacy" className="underline text-[#19533a]">
                    Privacy
                  </Link>{" "}
                  &amp;{" "}
                  <Link href="/terms" className="underline text-[#19533a]">
                    Terms
                  </Link>
                  .
                </span>
              </label>

              {/* Optional WhatsApp updates checkbox (unticked by default) */}
              <label className="flex items-start gap-2.5 rounded-lg border border-[#ece7dc] bg-white p-2.5 text-xs text-[#4a463d] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentMarketing}
                  onChange={(e) => setConsentMarketing(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#19533a]"
                />
                <span>{data.consentNotice.marketingText}</span>
              </label>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {formError}
                </div>
              )}

              {previewSuccessMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  {previewSuccessMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`min-h-[46px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${accentBg}`}
              >
                {submitting
                  ? lang === "kn"
                    ? "ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ..."
                    : "Submitting..."
                  : t(data.content.formConfig.submitLabel)}
              </button>
            </form>
          </div>
        </section>

        {/* Structured Content Sections (strictly plain escaped text) */}
        <section className="grid grid-cols-1 gap-6 @min-[700px]:grid-cols-2">
          {data.content.sections.map((section) => (
            <article
              key={section.id}
              className="rounded-xl border border-[#e5e0d5] bg-white p-5 space-y-3"
            >
              <h2 className="text-lg font-bold text-[#1e1c18]">
                {t(section.heading)}
              </h2>
              {t(section.body) && (
                <p className="text-sm leading-relaxed text-[#4f4b42]">
                  {t(section.body)}
                </p>
              )}
              {section.items.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {section.items.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-sm text-[#2c2a24]"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#19533a]" />
                      <span>{t(item)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </section>

        {/* Indicative EMI Calculator */}
        {data.content.emiDefaults.enabled && (
          <section className="rounded-2xl border border-[#dfd9cc] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5 text-[#92681a]" />
                <h2 className="text-lg font-bold text-[#1e1c18]">
                  {lang === "kn"
                    ? "ಅಂದಾಜು ಮಾಸಿಕ EMI ಲೆಕ್ಕಾಚಾರ"
                    : "Indicative Plot / Property EMI Estimator"}
                </h2>
              </div>
              <span className="text-xs text-[#5c574d]">
                {lang === "kn"
                  ? "ಸೂಚನಾತ್ಮಕ ಲೆಕ್ಕಾಚಾರ ಮಾತ್ರ"
                  : "Indicative calculation only"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-12">
              <div className="space-y-3 md:col-span-7 text-xs">
                <div>
                  <div className="flex justify-between font-medium">
                    <label htmlFor="emi-price">Property Price</label>
                    <span className="tabular-nums font-semibold">
                      {formatIndianCompact(priceInr)}
                    </span>
                  </div>
                  <input
                    id="emi-price"
                    type="range"
                    min={1_000_000}
                    max={30_000_000}
                    step={100_000}
                    value={priceInr}
                    onChange={(e) => setPriceInr(Number(e.target.value))}
                    className="mt-1 w-full accent-[#19533a]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="flex justify-between font-medium">
                      <label htmlFor="emi-down">Down Payment</label>
                      <span className="tabular-nums">{downPct}%</span>
                    </div>
                    <input
                      id="emi-down"
                      type="range"
                      min={10}
                      max={60}
                      step={5}
                      value={downPct}
                      onChange={(e) => setDownPct(Number(e.target.value))}
                      className="mt-1 w-full accent-[#19533a]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-medium">
                      <label htmlFor="emi-rate">Interest Rate</label>
                      <span className="tabular-nums">{ratePct.toFixed(2)}%</span>
                    </div>
                    <input
                      id="emi-rate"
                      type="range"
                      min={7}
                      max={14}
                      step={0.25}
                      value={ratePct}
                      onChange={(e) => setRatePct(Number(e.target.value))}
                      className="mt-1 w-full accent-[#19533a]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between font-medium">
                      <label htmlFor="emi-tenure">Tenure</label>
                      <span className="tabular-nums">{tenureYears} yrs</span>
                    </div>
                    <input
                      id="emi-tenure"
                      type="range"
                      min={3}
                      max={25}
                      step={1}
                      value={tenureYears}
                      onChange={(e) => setTenureYears(Number(e.target.value))}
                      className="mt-1 w-full accent-[#19533a]"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-4 md:col-span-5 space-y-2">
                <div className="text-xs text-[#5c574d]">Estimated Monthly EMI</div>
                <div className="text-2xl font-bold text-[#19533a] tabular-nums">
                  {formatINR(emi.monthlyEmiInr)}/mo
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-[#4a463d]">
                  <div>
                    <div className="text-[#6b665c]">Down payment</div>
                    <div className="font-semibold tabular-nums">
                      {formatIndianCompact(emi.downPaymentInr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6b665c]">Loan principal</div>
                    <div className="font-semibold tabular-nums">
                      {formatIndianCompact(emi.principalInr)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* RERA + Legal Footer */}
      <footer className="mt-10 border-t border-[#e5e0d5] bg-white px-4 py-6 pb-20 sm:pb-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 text-xs text-[#5c574d] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#19533a]" />
            <div>
              <div className="font-semibold text-[#22201b]">
                {data.project
                  ? `${data.project.name} — ${data.project.reraLine}`
                  : "Royal Infra Realty"}
              </div>
              <div>
                Prices, layouts &amp; EMI estimates are indicative and subject to
                formal allotment terms.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <Link href="/privacy" className="underline hover:text-[#22201b]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="underline hover:text-[#22201b]">
              Terms
            </Link>
          </div>
        </div>
      </footer>

      {/* Sticky WhatsApp Floating CTA (hidden automatically when number unset) */}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`${
            data.isPreview
              ? "sticky bottom-3 z-40 ml-auto mr-3 mb-3 w-fit"
              : "fixed bottom-4 right-4 z-40"
          } inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#166534] px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-[#14532d]`}
        >
          <MessageCircle className="h-4 w-4" />
          <span>{lang === "kn" ? "ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ಮಾತನಾಡಿ" : "WhatsApp Desk"}</span>
        </a>
      )}
    </div>
  );
}
