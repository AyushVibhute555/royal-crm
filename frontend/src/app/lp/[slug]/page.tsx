import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicLandingRenderer } from "@/features/landing-pages/public-landing-renderer";
import type { PublicLandingRenderResponse } from "@/lib/api-client";
import { getServerBackendUrl } from "@/lib/env";

async function fetchPublishedLanding(
  slug: string,
): Promise<PublicLandingRenderResponse | null> {
  try {
    const res = await fetch(
      `${getServerBackendUrl()}/api/public/landing-pages/${encodeURIComponent(slug)}`,
      { cache: "no-store" },
    );
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as PublicLandingRenderResponse;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await fetchPublishedLanding(slug);
  if (!page) {
    return { title: "Page Not Found" };
  }
  return {
    title: page.title,
    description: page.content.hero.subheadline.en,
  };
}

export default async function PublicLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await fetchPublishedLanding(slug);
  if (!data) {
    notFound();
  }

  return <PublicLandingRenderer data={data} />;
}
