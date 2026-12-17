import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getAuth } from "../../auth/index.js";
import { getAllowedOrigins, getEnv } from "../../config/env.js";
import { DEMO_USERS } from "../../db/seed/users.js";
import { getRequestSession } from "../../middleware/session.js";
import type { UserRole } from "../../middleware/authz.js";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { users } from "../../db/schema/index.js";
import { recordAuditLog } from "../audit/service.js";

function forwardSetCookies(source: Response, reply: FastifyReply): void {
  const setCookies =
    typeof source.headers.getSetCookie === "function"
      ? source.headers.getSetCookie()
      : [];

  if (setCookies.length > 0) {
    reply.header("set-cookie", setCookies);
    return;
  }

  const singleCookie = source.headers.get("set-cookie");
  if (singleCookie) {
    reply.header("set-cookie", singleCookie);
  }
}

function resolvePublicRequestOrigin(request: FastifyRequest): string {
  const env = getEnv();
  const allowedOrigins = getAllowedOrigins(env);
  const originHeader = request.headers.origin;
  if (typeof originHeader === "string" && allowedOrigins.includes(originHeader)) {
    return originHeader;
  }

  const xfHost = request.headers["x-forwarded-host"];
  const xfProto = request.headers["x-forwarded-proto"];
  if (typeof xfHost === "string" && xfHost.length > 0) {
    const proto = typeof xfProto === "string" ? xfProto.split(",")[0]!.trim() : "https";
    const candidate = `${proto}://${xfHost.split(",")[0]!.trim()}`;
    if (allowedOrigins.includes(candidate)) {
      return candidate;
    }
  }

  return env.BETTER_AUTH_URL ?? env.FRONTEND_URL;
}

function getFailedLoginIp(request: FastifyRequest): string | null {
  return request.ip ?? null;
}

export async function handleBetterAuth(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const origin = resolvePublicRequestOrigin(request);
  const url = new URL(request.url, origin);
  const headers = fromNodeHeaders(request.headers);

  const hasBody =
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    request.body !== undefined &&
    request.body !== null;

  const webRequest = new Request(url.toString(), {
    method: request.method,
    headers,
    ...(hasBody
      ? {
          body:
            typeof request.body === "string"
              ? request.body
              : JSON.stringify(request.body),
        }
      : {}),
  });

  const authResponse = await getAuth().handler(webRequest);

  if (!authResponse.ok && request.url.includes("/sign-in/email")) {
    const body = typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? {});
    let email: string | undefined;
    try {
      email = (JSON.parse(body) as { email?: string }).email;
    } catch {
      email = undefined;
    }
    if (email) {
      const db = getDb();
      const [user] = await db
        .select({ id: users.id, orgId: users.orgId, role: users.role })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (user?.orgId) {
        await recordAuditLog({
          orgId: user.orgId,
          actorUserId: user.id,
          actorRole: user.role,
          action: "failed_login",
          targetType: "auth",
          targetId: user.id,
          ipAddress: getFailedLoginIp(request),
          metadata: { result: "authentication_failed" },
        }).catch(() => {});
      }
    }
  }

  reply.status(authResponse.status);
  authResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") {
      reply.header(key, value);
    }
  });
  forwardSetCookies(authResponse, reply);

  const bodyText = authResponse.body ? await authResponse.text() : "";
  return reply.send(bodyText);
}

export async function handleGetSession(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const session = await getRequestSession(request);
  if (!session) {
    return reply.status(401).send({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required",
        requestId: request.id,
      },
    });
  }
  return reply.status(200).send(session);
}

export async function handleDemoRoleSwitch(
  request: FastifyRequest<{ Body: { role: UserRole } }>,
  reply: FastifyReply,
) {
  const env = getEnv();
  if (!env.DEMO_MODE || !env.DEMO_PASSWORD) {
    return reply.status(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Demo mode is disabled",
        requestId: request.id,
      },
    });
  }

  const targetUser = DEMO_USERS.find(
    (u) => u.isPrimaryRoleDemo && u.role === request.body.role,
  );
  if (!targetUser) {
    return reply.status(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Demo user not found",
        requestId: request.id,
      },
    });
  }

  const auth = getAuth();
  const authResponse = await auth.api.signInEmail({
    body: {
      email: targetUser.email,
      password: env.DEMO_PASSWORD,
      rememberMe: true,
    },
    headers: fromNodeHeaders(request.headers),
    asResponse: true,
  });

  if (!authResponse.ok) {
    const db = getDb();
    const [user] = await db
      .select({ id: users.id, orgId: users.orgId, role: users.role })
      .from(users)
      .where(eq(users.email, targetUser.email))
      .limit(1);
    if (user?.orgId) {
      await recordAuditLog({
        orgId: user.orgId,
        actorUserId: user.id,
        actorRole: user.role,
        action: "failed_login",
        targetType: "demo_role_switch",
        targetId: user.id,
        ipAddress: getFailedLoginIp(request),
        metadata: { result: "demo_authentication_failed" },
      }).catch(() => {});
    }
    return reply.status(400).send({
      error: {
        code: "DEMO_USER_NOT_SEEDED",
        message: "Demo user not seeded yet. Run npm run db:seed first.",
        requestId: request.id,
      },
    });
  }

  forwardSetCookies(authResponse, reply);
  return reply.status(200).send({
    ok: true,
    user: {
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
    },
  });
}
