import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { EventsHubView } from "@/features/events/events-hub-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Events" };

export default async function EventsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Events & Exhibitions" />;
  }

  return <EventsHubView />;
}
