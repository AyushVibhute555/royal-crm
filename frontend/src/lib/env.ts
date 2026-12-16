import { z } from "zod";

const serverEnvSchema = z.object({
  BACKEND_URL: z.string().url().default("http://localhost:4000"),
});

export const PUBLIC_APP_NAME =
  process.env.NEXT_PUBLIC_APP_NAME || "Royal Infra Realty";

export const PUBLIC_APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
).replace(/\/+$/, "");

export function getServerBackendUrl(): string {
  const parsed = serverEnvSchema.safeParse({
    BACKEND_URL: process.env.BACKEND_URL || "http://localhost:4000",
  });
  if (!parsed.success) {
    throw new Error("Invalid frontend BACKEND_URL configuration");
  }
  return parsed.data.BACKEND_URL.replace(/\/+$/, "");
}
