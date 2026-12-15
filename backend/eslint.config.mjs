import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "drizzle/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"],
              message: "Backend must not import Next.js or React UI libraries.",
            },
            {
              group: ["**/frontend/**", "../frontend*", "../../frontend*"],
              message: "Backend must not import from frontend across project boundaries.",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read environment variables only inside backend/src/config/env.ts.",
        },
      ],
    },
  },
  {
    files: ["src/config/**/*.ts", "drizzle.config.ts"],
    rules: {
      "no-restricted-properties": "off",
    },
  },
);
