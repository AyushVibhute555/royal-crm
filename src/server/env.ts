import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const booleanFromEnv = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((val) => val === "true" || val === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(16, "BETTER_AUTH_SECRET must be at least 16 characters"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DEMO_MODE: booleanFromEnv,
  DEMO_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
  DEMO_TIME_SCALE: z.coerce.number().positive().default(1),
  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_MODE: z.enum(["simulated", "live"]).default("simulated"),
  WHATSAPP_PHONE_NUMBER_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_VERIFY_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  WHATSAPP_ALLOWLIST: z.string().default(""),
  META_APP_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  META_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/, "META_GRAPH_VERSION must match vXX.X")
    .default("v27.0"),
  META_CAPI_MODE: z.enum(["simulated", "live"]).default("simulated"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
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

export function getWhatsAppAllowlist(): string[] {
  const raw = getEnv().WHATSAPP_ALLOWLIST;
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}
