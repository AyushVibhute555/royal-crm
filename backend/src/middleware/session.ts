import { fromNodeHeaders } from "better-auth/node";
import type { FastifyRequest } from "fastify";
import { getAuth } from "../auth/index.js";
import {
  AuthorizationError,
  assertRole,
  normalizeRole,
  type AuthUserContext,
  type UserRole,
} from "./authz.js";

export interface AuthenticatedSession {
  user: AuthUserContext & {
    name: string;
    email: string;
    preferredUnit: string;
  };
  session: {
    id: string;
    expiresAt: string;
  };
}

export async function getRequestSession(
  request: FastifyRequest,
): Promise<AuthenticatedSession | null> {
  const auth = getAuth();
  const result = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!result) {
    return null;
  }

  const rawUser = result.user as {
    id: string;
    name: string;
    email: string;
    orgId?: string | null;
    role?: string | null;
    preferredUnit?: string | null;
    isActive?: boolean;
  };

  return {
    user: {
      id: rawUser.id,
      name: rawUser.name,
      email: rawUser.email,
      orgId: rawUser.orgId ?? null,
      role: normalizeRole(rawUser.role),
      preferredUnit: rawUser.preferredUnit ?? "sqft",
      isActive: rawUser.isActive ?? true,
    },
    session: {
      id: result.session.id,
      expiresAt: result.session.expiresAt.toISOString(),
    },
  };
}

export async function requireSession(
  request: FastifyRequest,
): Promise<AuthenticatedSession> {
  const session = await getRequestSession(request);
  if (!session) {
    throw new AuthorizationError("Authentication required", 401);
  }
  if (!session.user.isActive) {
    throw new AuthorizationError("Account is inactive", 403);
  }
  return session;
}

export async function requireRoles(
  request: FastifyRequest,
  allowedRoles: readonly UserRole[],
): Promise<AuthenticatedSession> {
  const session = await requireSession(request);
  assertRole(session.user, allowedRoles);
  return session;
}
