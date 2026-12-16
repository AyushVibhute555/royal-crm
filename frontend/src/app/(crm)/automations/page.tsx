import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { AutomationsHubView } from "@/features/automations/automations-hub-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Automations" };

export default async function AutomationsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role !== "owner_admin" && role !== "manager") {
    return <AccessRestricted role={role} area="Automations Engine" />;
  }

  return <AutomationsHubView />;
}
