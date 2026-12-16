import { CheckCircle2, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { PublicLandingRenderResponse } from "@/lib/api-client";
import { getServerBackendUrl } from "@/lib/env";

export const metadata = { title: "Enquiry Received" };

async function fetchPublishedLanding(
  slug: string,
): Promise<PublicLandingRenderResponse | null> {
  try {
    const res = await fetch(
      `${getServerBackendUrl()}/api/public/landing-pages/${encodeURIComponent(slug)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicLandingRenderResponse;
  } catch {
    return null;
  }
}

export default async function PublicLandingThanksPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { slug } = await params;
  const { lang } = await searchParams;
  const data = await fetchPublishedLanding(slug);
  if (!data) {
    notFound();
  }

  const isKn = lang === "kn";
  const formCfg = data.content.formConfig;

  return (
    <main
      className={`flex min-h-screen items-center justify-center bg-[#faf8f4] px-4 py-12 text-[#22201b] ${
        isKn ? "font-kannada" : ""
      }`}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#dfd9cc] bg-white p-6 text-center shadow-sm sm:p-8 space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f5ee] text-[#19533a]">
          <CheckCircle2 className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#1e1c18] sm:text-2xl">
            {isKn ? formCfg.thankYouTitle.kn : formCfg.thankYouTitle.en}
          </h1>
          <p className="text-sm leading-relaxed text-[#4f4b42]">
            {isKn ? formCfg.thankYouMessage.kn : formCfg.thankYouMessage.en}
          </p>
        </div>

        {data.project && (
          <div className="rounded-lg border border-[#ece7dc] bg-[#faf8f4] p-3 text-xs text-[#5c574d]">
            <div className="font-semibold text-[#22201b]">{data.project.name}</div>
            <div>{data.project.reraLine}</div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 text-xs">
          <Link
            href={`/lp/${slug}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#d6d0c4] px-4 py-2 font-medium text-[#22201b] hover:bg-[#f2efe8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isKn ? "ಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ" : "Back to project page"}
          </Link>
          <Link href="/privacy" className="underline text-[#5c574d]">
            Privacy Policy
          </Link>
        </div>
      </div>
    </main>
  );
}
