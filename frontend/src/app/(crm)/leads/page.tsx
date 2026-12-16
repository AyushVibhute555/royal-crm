import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { LeadsWorkspace } from "@/features/leads/leads-workspace";
import { canAccessRoute, normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Leads" };

export default async function LeadsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (!canAccessRoute(role, "/leads")) {
    return <AccessRestricted role={role} area="Leads" />;
  }

  return <LeadsWorkspace userRole={role} />;
}
