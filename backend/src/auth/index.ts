import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import { getAllowedOrigins, getEnv } from "../config/env.js";
import { getDb } from "../db/client.js";
import {
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "../db/schema/index.js";
import { recordAuditLog } from "../modules/audit/service.js";

function createAuthInstance() {
  const env = getEnv();
  const db = getDb();
  const publicBaseUrl = env.BETTER_AUTH_URL ?? env.FRONTEND_URL;
  const isProd = env.NODE_ENV === "production";

  return betterAuth({
    baseURL: publicBaseUrl,
    trustedOrigins: getAllowedOrigins(env),
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        rateLimit: rateLimits,
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: false,
      },
    },
    user: {
      additionalFields: {
        orgId: {
          type: "string",
          required: false,
          input: false,
        },
        teamId: {
          type: "string",
          required: false,
          input: false,
        },
        role: {
          type: "string",
          required: true,
          defaultValue: "agent",
          input: false,
        },
        preferredUnit: {
          type: "string",
          required: true,
          defaultValue: "sqft",
          input: false,
        },
        isActive: {
          type: "boolean",
          required: true,
          defaultValue: true,
          input: false,
        },
        phone: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "rateLimit",
      window: 60,
      max: 30,
      customRules: {
        "/sign-in/email": {
          window: 60,
          max: 10,
        },
      },
    },
    advanced: {
      trustedProxyHeaders: true,
      useSecureCookies: isProd,
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip", "cf-connecting-ip"],
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [user] = await db
              .select({ orgId: users.orgId, isActive: users.isActive })
              .from(users)
              .where(eq(users.id, session.userId))
              .limit(1);

            if (!user || !user.isActive) {
              return false;
            }

            return {
              data: {
                ...session,
                orgId: user.orgId ?? undefined,
              },
            };
          },
          after: async (session) => {
            const [user] = await db
              .select({ orgId: users.orgId, role: users.role })
              .from(users)
              .where(eq(users.id, session.userId))
              .limit(1);

            if (user?.orgId) {
              await recordAuditLog({
                orgId: user.orgId,
                actorUserId: session.userId,
                actorRole: user.role,
                action: "login",
                targetType: "session",
                targetId: session.id,
                ipAddress: session.ipAddress ?? null,
              }).catch(() => {});
            }
          },
        },
        delete: {
          after: async (session) => {
            const [user] = await db
              .select({ orgId: users.orgId, role: users.role })
              .from(users)
              .where(eq(users.id, session.userId))
              .limit(1);

            if (user?.orgId) {
              await recordAuditLog({
                orgId: user.orgId,
                actorUserId: session.userId,
                actorRole: user.role,
                action: "logout",
                targetType: "session",
                targetId: session.id,
                ipAddress: session.ipAddress ?? null,
              }).catch(() => {});
            }
          },
        },
      },
    },
  });
}

export type AppAuth = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as unknown as {
  betterAuthInstance: AppAuth | undefined;
};

export function getAuth(): AppAuth {
  if (!globalForAuth.betterAuthInstance) {
    globalForAuth.betterAuthInstance = createAuthInstance();
  }
  return globalForAuth.betterAuthInstance;
}
