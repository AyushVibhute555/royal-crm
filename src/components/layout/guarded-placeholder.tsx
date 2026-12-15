import { checkRouteAccess } from "@/server/authz/server";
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
  const { allowed, user } = await checkRouteAccess(route);

  if (!allowed) {
    return <AccessRestricted role={user.role} area={title} />;
  }

  return (
    <ModulePlaceholder
      title={title}
      description={description}
      milestone={milestone}
    />
  );
}
