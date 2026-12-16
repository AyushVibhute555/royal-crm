import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { CampaignsWorkspace } from "@/features/campaigns/campaigns-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Campaigns & Attribution" />;
  }

  return <CampaignsWorkspace userRole={role} />;
}
