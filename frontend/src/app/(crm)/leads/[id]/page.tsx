import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { LeadDetailPageClient } from "@/features/leads/lead-detail-page";
import { canAccessRoute, normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Lead Details" };

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (!canAccessRoute(role, "/leads")) {
    return <AccessRestricted role={role} area="Leads" />;
  }

  const { id } = await params;
  return <LeadDetailPageClient leadId={id} userRole={role} />;
}
