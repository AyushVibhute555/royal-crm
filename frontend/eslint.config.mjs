import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".next-e2e/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      "react/no-danger": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "better-auth",
              message:
                "Frontend must not import server-side better-auth. Use better-auth/react or better-auth/client/*.",
            },
          ],
          patterns: [
            {
              group: [
                "pg",
                "pg/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "drizzle-kit",
                "fastify",
                "@fastify/*",
                "pino",
                "dotenv",
                "better-auth/adapters/*",
                "better-auth/crypto",
                "better-auth/node",
                "better-auth/next-js",
              ],
              message:
                "Frontend must not import backend/database/server-only libraries.",
            },
            {
              group: ["**/backend/**", "../backend*", "../../backend*", "../../../backend*"],
              message:
                "Frontend must not import files from /backend across project boundaries.",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read environment variables only inside frontend/src/lib/env.ts.",
        },
      ],
    },
  },
  {
    files: ["src/lib/env.ts", "next.config.ts"],
    rules: {
      "no-restricted-properties": "off",
    },
  },
]);

export default eslintConfig;
