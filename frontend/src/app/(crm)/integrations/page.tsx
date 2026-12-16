import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { IntegrationsWorkspace } from "@/features/integrations/integrations-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Integrations Hub" />;
  }

  return <IntegrationsWorkspace userRole={role} />;
}
