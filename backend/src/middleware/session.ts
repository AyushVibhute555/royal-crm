import { fromNodeHeaders } from "better-auth/node";
import type { FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import { getAuth } from "../auth/index.js";
import { getDb } from "../db/client.js";
import { sessions, users } from "../db/schema/index.js";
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
  const db = getDb();
  const sessionUserId = (result.user as { id: string }).id;
  const [activeSession] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.id, result.session.id))
    .limit(1);
  if (!activeSession) {
    return null;
  }
  const [dbUser] = await db
    .select({
      isActive: users.isActive,
      orgId: users.orgId,
      role: users.role,
    })
    .from(users)
    .where(eq(users.id, sessionUserId))
    .limit(1);
  if (!dbUser?.isActive) {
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
  if (dbUser) {
    rawUser.orgId = dbUser.orgId;
    rawUser.role = dbUser.role;
    rawUser.isActive = dbUser.isActive;
  }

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
    throw new AuthorizationError("Authentication required", 401);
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
