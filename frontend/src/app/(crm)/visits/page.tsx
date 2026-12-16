import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { VisitsHubView } from "@/features/visits/visits-hub-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Site Visits" };

export default async function VisitsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "marketing") {
    return <AccessRestricted role={role} area="Site Visits" />;
  }

  return <VisitsHubView />;
}
