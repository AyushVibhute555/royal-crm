import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { EventDetailView } from "@/features/events/event-detail-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Event Detail" };

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Events & Exhibitions" />;
  }

  const { id } = await params;
  return <EventDetailView eventId={id} />;
}
