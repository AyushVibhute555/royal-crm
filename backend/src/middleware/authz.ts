export const USER_ROLES = [
  "owner_admin",
  "manager",
  "agent",
  "marketing",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthUserContext {
  id: string;
  orgId: string | null;
  role: UserRole;
  isActive: boolean;
}

export interface RolePermissions {
  leadScope: "all" | "own_and_assigned" | "aggregates_only";
  contactVisibility: "full" | "masked_with_reveal" | "never";
  csvExport: "logged" | "admin_approved" | "none" | "aggregates_only";
  reportsScope: "all" | "own_performance" | "campaign_and_roi_only";
  inboxScope: "all" | "own" | "none";
  campaignsAndLandingPages: boolean;
  securityAccess: "full" | "limited" | "none";
  settingsAccess: "full" | "limited" | "none";
  demoControl: boolean;
}

const PERMISSION_MATRIX: Record<UserRole, RolePermissions> = {
  owner_admin: {
    leadScope: "all",
    contactVisibility: "full",
    csvExport: "logged",
    reportsScope: "all",
    inboxScope: "all",
    campaignsAndLandingPages: true,
    securityAccess: "full",
    settingsAccess: "full",
    demoControl: true,
  },
  manager: {
    leadScope: "all",
    contactVisibility: "full",
    csvExport: "admin_approved",
    reportsScope: "all",
    inboxScope: "all",
    campaignsAndLandingPages: true,
    securityAccess: "limited",
    settingsAccess: "limited",
    demoControl: false,
  },
  agent: {
    leadScope: "own_and_assigned",
    contactVisibility: "masked_with_reveal",
    csvExport: "none",
    reportsScope: "own_performance",
    inboxScope: "own",
    campaignsAndLandingPages: false,
    securityAccess: "none",
    settingsAccess: "none",
    demoControl: false,
  },
  marketing: {
    leadScope: "aggregates_only",
    contactVisibility: "never",
    csvExport: "aggregates_only",
    reportsScope: "campaign_and_roi_only",
    inboxScope: "none",
    campaignsAndLandingPages: true,
    securityAccess: "none",
    settingsAccess: "none",
    demoControl: false,
  },
};

export class AuthorizationError extends Error {
  readonly statusCode: number;

  constructor(message = "Forbidden", statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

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

export function getRolePermissions(role: UserRole): RolePermissions {
  return PERMISSION_MATRIX[role];
}

export function assertRole(
  user: AuthUserContext | null | undefined,
  allowedRoles: readonly UserRole[],
): AuthUserContext {
  if (!user) {
    throw new AuthorizationError("Authentication required", 401);
  }
  if (!user.isActive) {
    throw new AuthorizationError("Account is inactive", 403);
  }
  if (!allowedRoles.includes(user.role)) {
    throw new AuthorizationError("Insufficient permissions for this action", 403);
  }
  return user;
}

export function canExportLeadCsv(
  role: UserRole,
  options?: { managerExportApproved?: boolean },
): boolean {
  const perms = getRolePermissions(role);
  if (perms.csvExport === "logged") {
    return true;
  }
  if (perms.csvExport === "admin_approved") {
    return Boolean(options?.managerExportApproved);
  }
  return false;
}

export function canExportAggregatedReports(role: UserRole): boolean {
  const perms = getRolePermissions(role);
  return perms.csvExport === "logged" || perms.csvExport === "admin_approved" || perms.csvExport === "aggregates_only";
}

export function canAccessRoute(role: UserRole, pathname: string): boolean {
  const perms = getRolePermissions(role);
  const path = pathname.split("?")[0] ?? pathname;

  if (path === "/dashboard" || path === "/phase2-preview" || path === "/reports") {
    return true;
  }
  if (path.startsWith("/leads") || path.startsWith("/pipeline") || path.startsWith("/inventory") || path.startsWith("/visits")) {
    return perms.leadScope !== "aggregates_only";
  }
  if (path.startsWith("/inbox")) {
    return perms.inboxScope !== "none";
  }
  if (
    path.startsWith("/campaigns") ||
    path.startsWith("/landing-pages") ||
    path.startsWith("/events")
  ) {
    return perms.campaignsAndLandingPages;
  }
  if (
    path.startsWith("/automations") ||
    path.startsWith("/integrations") ||
    path.startsWith("/security") ||
    path.startsWith("/settings")
  ) {
    return perms.securityAccess !== "none";
  }
  if (path.startsWith("/demo-control")) {
    return perms.demoControl;
  }

  return true;
}

export function getLeadOwnerFilter(user: AuthUserContext): {
  mode: "all" | "owner_only" | "forbidden";
  ownerId?: string;
} {
  if (!user.isActive) {
    return { mode: "forbidden" };
  }
  const perms = getRolePermissions(user.role);
  if (perms.leadScope === "all") {
    return { mode: "all" };
  }
  if (perms.leadScope === "own_and_assigned") {
    return { mode: "owner_only", ownerId: user.id };
  }
  return { mode: "forbidden" };
}
