"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { AppAuth } from "@/server/auth";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<AppAuth>()],
});
