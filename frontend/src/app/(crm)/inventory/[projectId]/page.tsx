import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { ProjectBoardView } from "@/features/inventory/project-board-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Plot Board" };

export default async function ProjectInventoryPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "marketing") {
    return <AccessRestricted role={role} area="Plot Board & Holds" />;
  }

  const { projectId } = await params;
  return (
    <ProjectBoardView
      projectId={projectId}
      userRole={role}
      defaultUnit={session.user.preferredUnit}
    />
  );
}
