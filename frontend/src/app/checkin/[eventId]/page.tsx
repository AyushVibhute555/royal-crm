import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicCheckinView } from "@/features/events/public-checkin-view";
import type { PublicEventInfoResponse } from "@/lib/api-client";
import { getServerBackendUrl } from "@/lib/env";

async function fetchPublicEventInfo(
  eventId: string,
): Promise<PublicEventInfoResponse | null> {
  try {
    const res = await fetch(
      `${getServerBackendUrl()}/api/public/checkin/${encodeURIComponent(eventId)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicEventInfoResponse;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<Metadata> {
  const { eventId } = await params;
  const event = await fetchPublicEventInfo(eventId);
  return {
    title: event ? `Check-In · ${event.title}` : "Event Not Found",
  };
}

export default async function PublicCheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { eventId } = await params;
  const { token } = await searchParams;
  const event = await fetchPublicEventInfo(eventId);
  if (!event) {
    notFound();
  }
  return <PublicCheckinView event={event} initialToken={token} />;
}
