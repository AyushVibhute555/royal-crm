import { redirect } from "next/navigation";
import { fetchServerSession } from "@/lib/server-api";
import { canAccessRoute, normalizeRole } from "@/lib/permissions";
import { AccessRestricted } from "./access-restricted";
import { ModulePlaceholder } from "./module-placeholder";

interface GuardedPlaceholderProps {
  route: string;
  title: string;
  description: string;
  milestone: string;
}

export async function GuardedPlaceholder({
  route,
  title,
  description,
  milestone,
}: GuardedPlaceholderProps) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (!canAccessRoute(role, route)) {
    return <AccessRestricted role={role} area={title} />;
  }

  return (
    <ModulePlaceholder
      title={title}
      description={description}
      milestone={milestone}
    />
  );
}
