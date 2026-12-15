import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAuth } from "@/server/auth";
import { getEnv } from "@/server/env";
import { DEMO_USERS } from "@/server/seed/users";

const roleSwitchSchema = z.object({
  role: z.enum(["owner_admin", "manager", "agent", "marketing"]),
});

export async function POST(request: NextRequest) {
  const env = getEnv();
  if (!env.DEMO_MODE || !env.DEMO_PASSWORD) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = roleSwitchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const targetUser = DEMO_USERS.find(
    (u) => u.isPrimaryRoleDemo && u.role === parsed.data.role,
  );
  if (!targetUser) {
    return NextResponse.json({ error: "Demo user not found" }, { status: 404 });
  }

  // Calls Better Auth's internal endpoint API directly so switching demo roles
  // does not trip HTTP /api/auth/sign-in/email rate limits.
  const auth = getAuth();
  const authResponse = await auth.api.signInEmail({
    body: {
      email: targetUser.email,
      password: env.DEMO_PASSWORD,
      rememberMe: true,
    },
    headers: request.headers,
    asResponse: true,
  });

  if (!authResponse.ok) {
    return NextResponse.json(
      { error: "Demo user not seeded yet. Run npm run db:seed first." },
      { status: 400 },
    );
  }

  const response = NextResponse.json({
    ok: true,
    user: {
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
    },
  });

  const setCookies =
    typeof authResponse.headers.getSetCookie === "function"
      ? authResponse.headers.getSetCookie()
      : [];

  if (setCookies.length > 0) {
    for (const cookie of setCookies) {
      response.headers.append("set-cookie", cookie);
    }
  } else {
    const singleCookie = authResponse.headers.get("set-cookie");
    if (singleCookie) {
      response.headers.set("set-cookie", singleCookie);
    }
  }

  return response;
}
