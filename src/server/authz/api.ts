import { NextResponse } from "next/server";
import { getServerSession } from "@/server/auth/session";
import {
  AuthorizationError,
  normalizeRole,
  type AuthUserContext,
} from "./permissions";

export async function getApiAuthUser(): Promise<AuthUserContext | null> {
  const session = await getServerSession();
  if (!session) {
    return null;
  }

  const rawUser = session.user as {
    id: string;
    orgId?: string | null;
    role?: string | null;
    isActive?: boolean;
  };

  return {
    id: rawUser.id,
    orgId: rawUser.orgId ?? null,
    role: normalizeRole(rawUser.role),
    isActive: rawUser.isActive ?? true,
  };
}

export function jsonAuthError(error: unknown) {
  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode },
    );
  }
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 },
  );
}
