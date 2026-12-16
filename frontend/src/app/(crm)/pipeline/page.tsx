import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { PipelineWorkspace } from "@/features/pipeline/pipeline-workspace";
import { canAccessRoute, normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (!canAccessRoute(role, "/pipeline")) {
    return <AccessRestricted role={role} area="Pipeline" />;
  }

  return <PipelineWorkspace userRole={role} />;
}
