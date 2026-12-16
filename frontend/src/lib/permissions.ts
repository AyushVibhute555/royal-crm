export const USER_ROLES = [
  "owner_admin",
  "manager",
  "agent",
  "marketing",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export function normalizeRole(role: string | null | undefined): UserRole {
  if (
    role === "owner_admin" ||
    role === "manager" ||
    role === "agent" ||
    role === "marketing"
  ) {
    return role;
  }
  return "agent";
}

export function canAccessRoute(role: UserRole, pathname: string): boolean {
  const path = pathname.split("?")[0] ?? pathname;

  if (
    path === "/dashboard" ||
    path === "/phase2-preview" ||
    path === "/reports"
  ) {
    return true;
  }
  if (path === "/inventory") {
    return true;
  }
  if (
    path.startsWith("/leads") ||
    path.startsWith("/pipeline") ||
    path.startsWith("/bookings") ||
    path.startsWith("/inventory/") ||
    path.startsWith("/visits")
  ) {
    return role !== "marketing";
  }
  if (path.startsWith("/inbox")) {
    return role !== "marketing";
  }
  if (
    path.startsWith("/campaigns") ||
    path.startsWith("/landing-pages") ||
    path.startsWith("/events")
  ) {
    return role !== "agent";
  }
  if (
    path.startsWith("/automations") ||
    path.startsWith("/integrations") ||
    path.startsWith("/security") ||
    path.startsWith("/settings")
  ) {
    return role === "owner_admin" || role === "manager";
  }
  if (path.startsWith("/demo-control")) {
    return role === "owner_admin";
  }

  return true;
}
