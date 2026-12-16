import Link from "next/link";
import type { PublicLegalResponse } from "@/lib/api-client";
import { getServerBackendUrl } from "@/lib/env";

export const metadata = { title: "Privacy Policy" };

async function fetchLegal(): Promise<PublicLegalResponse | null> {
  try {
    const res = await fetch(`${getServerBackendUrl()}/api/public/legal`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicLegalResponse;
  } catch {
    return null;
  }
}

export default async function PublicPrivacyPage() {
  const legal = await fetchLegal();

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-10 text-[#22201b]">
      <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-[#dfd9cc] bg-white p-6 sm:p-8">
        <div className="space-y-2 border-b border-[#ece7dc] pb-4">
          <span className="inline-block rounded-full border border-[#d6d0c4] bg-[#f4efe4] px-3 py-1 text-xs font-medium text-[#5a4518]">
            {legal?.legalNoticeLabel ??
              "Template text, to be reviewed by the company's legal counsel"}
          </span>
          <h1 className="text-2xl font-bold text-[#1e1c18]">
            Privacy Policy — {legal?.companyName ?? "Royal Indian Realty"}
          </h1>
          {legal && (
            <p className="text-xs text-[#5c574d]">
              Active consent notice version:{" "}
              <code>{legal.consentNotice.version}</code> • Hash:{" "}
              <code className="break-all">{legal.consentNotice.noticeHash}</code>
            </p>
          )}
        </div>

        <div className="space-y-5 text-sm leading-relaxed text-[#3f3b33]">
          {(legal?.privacySections ?? []).map((s, idx) => (
            <section key={idx} className="space-y-1.5">
              <h2 className="text-base font-semibold text-[#1e1c18]">
                {s.heading}
              </h2>
              <p>{s.body}</p>
            </section>
          ))}
        </div>

        <div className="flex items-center gap-4 border-t border-[#ece7dc] pt-4 text-xs">
          <Link href="/terms" className="underline hover:text-[#1e1c18]">
            View Terms of Use
          </Link>
        </div>
      </article>
    </main>
  );
}
