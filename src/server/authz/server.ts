import { redirect } from "next/navigation";
import { getServerSession } from "@/server/auth/session";
import {
  assertRole,
  canAccessRoute,
  normalizeRole,
  type AuthUserContext,
  type UserRole,
} from "./permissions";

export async function getCurrentCrmUser(): Promise<AuthUserContext> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const rawUser = session.user as {
    id: string;
    orgId?: string | null;
    role?: string | null;
    isActive?: boolean;
  };

  return {
    id: rawUser.id,
    orgId: rawUser.orgId ?? null,
    role: normalizeRole(rawUser.role),
    isActive: rawUser.isActive ?? true,
  };
}

export async function requireCrmRole(
  allowedRoles: readonly UserRole[],
): Promise<AuthUserContext> {
  const user = await getCurrentCrmUser();
  return assertRole(user, allowedRoles);
}

export async function checkRouteAccess(pathname: string): Promise<{
  allowed: boolean;
  user: AuthUserContext;
}> {
  const user = await getCurrentCrmUser();
  return {
    allowed: user.isActive && canAccessRoute(user.role, pathname),
    user,
  };
}
