import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { CampaignDetailWorkspace } from "@/features/campaigns/campaign-detail-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Campaign Detail" };

export default async function CampaignDetailPage({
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
    return <AccessRestricted role={role} area="Campaign Detail" />;
  }

  const { id } = await params;
  return <CampaignDetailWorkspace campaignId={id} />;
}
