import "dotenv/config";
import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const booleanFromEnv = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((val) => val === "true" || val === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  APP_URL: z.string().url().default("http://localhost:4000"),
  BACKEND_PUBLIC_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default("http://localhost:4000"),
  ),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_URL_TEST: z.preprocess(
    emptyToUndefined,
    z.string().min(1).optional(),
  ),
  BETTER_AUTH_SECRET: z
    .string()
    .min(16, "BETTER_AUTH_SECRET must be at least 16 characters"),
  PUBLIC_FORM_SECRET: z
    .string()
    .min(16, "PUBLIC_FORM_SECRET must be at least 16 characters"),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  DEMO_MODE: booleanFromEnv,
  DEMO_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
  DEMO_TIME_SCALE: z.coerce.number().positive().default(1),
  SEED_ANCHOR_DATE: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), {
        message: "SEED_ANCHOR_DATE must be a valid ISO date or timestamp",
      })
      .optional(),
  ),
  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_MODE: z.enum(["simulated", "live"]).default("simulated"),
  WHATSAPP_PHONE_NUMBER_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_VERIFY_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_ALLOWLIST: z.string().default(""),
  WEBHOOKS_ENABLED: z.enum(["true", "false", "1", "0"]).optional(),
  META_APP_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  META_LEADS_VERIFY_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  LINKEDIN_SIMULATED_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  META_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/, "META_GRAPH_VERSION must match vXX.X")
    .default("v27.0"),
  META_CAPI_MODE: z.enum(["simulated", "live"]).default("simulated"),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, "WEBHOOKS_ENABLED"> & {
  WEBHOOKS_ENABLED: boolean;
};

let cachedEnv: AppEnv | null = null;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const data = parsed.data;
  if (data.META_CAPI_MODE === "live") {
    throw new Error(
      "Invalid environment configuration: META_CAPI_MODE=live is refused in M4b/M5; set META_CAPI_MODE=simulated.",
    );
  }
  if (data.WHATSAPP_MODE === "live") {
    const missingWa: string[] = [];
    if (!data.WHATSAPP_PHONE_NUMBER_ID) {
      missingWa.push("WHATSAPP_PHONE_NUMBER_ID");
    }
    if (!data.WHATSAPP_ACCESS_TOKEN || data.WHATSAPP_ACCESS_TOKEN.length < 16) {
      missingWa.push("WHATSAPP_ACCESS_TOKEN (>=16 chars)");
    }
    if (!data.WHATSAPP_VERIFY_TOKEN || data.WHATSAPP_VERIFY_TOKEN.length < 8) {
      missingWa.push("WHATSAPP_VERIFY_TOKEN (>=8 chars)");
    }
    if (!data.META_APP_SECRET || data.META_APP_SECRET.length < 16) {
      missingWa.push("META_APP_SECRET (>=16 chars)");
    }
    if (missingWa.length > 0) {
      throw new Error(
        `Invalid environment configuration: WHATSAPP_MODE=live requires ${missingWa.join(", ")} (no built-in secret defaults allowed).`,
      );
    }
  }
  const webhooksEnabled =
    data.WEBHOOKS_ENABLED !== undefined
      ? data.WEBHOOKS_ENABLED === "true" || data.WEBHOOKS_ENABLED === "1"
      : data.NODE_ENV !== "test";

  if (webhooksEnabled) {
    const missing: string[] = [];
    if (!data.META_APP_SECRET || data.META_APP_SECRET.length < 16) {
      missing.push("META_APP_SECRET (>=16 chars)");
    }
    if (!data.META_LEADS_VERIFY_TOKEN || data.META_LEADS_VERIFY_TOKEN.length < 8) {
      missing.push("META_LEADS_VERIFY_TOKEN (>=8 chars)");
    }
    if (!data.LINKEDIN_SIMULATED_SECRET || data.LINKEDIN_SIMULATED_SECRET.length < 16) {
      missing.push("LINKEDIN_SIMULATED_SECRET (>=16 chars)");
    }
    if (missing.length > 0) {
      throw new Error(
        `Invalid environment configuration: Webhooks are enabled cleanly requiring ${missing.join(", ")} (no built-in secret defaults allowed).`,
      );
    }
  }

  return {
    ...data,
    WEBHOOKS_ENABLED: webhooksEnabled,
  };
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function getAllowedOrigins(env: AppEnv = getEnv()): string[] {
  if (env.NODE_ENV === "production") {
    return Array.from(
      new Set([env.FRONTEND_URL, ...(env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : [])]),
    );
  }
  return Array.from(
    new Set([
      env.FRONTEND_URL,
      ...(env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : []),
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]),
  );
}

export function getWhatsAppAllowlist(): string[] {
  const raw = getEnv().WHATSAPP_ALLOWLIST;
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getFixtureUserEnv(): {
  email: string;
  name: string;
  role: "owner_admin" | "manager" | "agent" | "marketing";
  password: string | undefined;
} {
  const roleRaw = process.env.FIXTURE_USER_ROLE;
  const role =
    roleRaw === "owner_admin" ||
    roleRaw === "manager" ||
    roleRaw === "agent" ||
    roleRaw === "marketing"
      ? roleRaw
      : "owner_admin";

  return {
    email: process.env.FIXTURE_USER_EMAIL ?? "admin@royalinfra.demo",
    name: process.env.FIXTURE_USER_NAME ?? "Arjun Rao (Owner)",
    role,
    password: process.env.FIXTURE_USER_PASSWORD ?? getEnv().DEMO_PASSWORD,
  };
}
