import type { ReactNode } from "react";
import { requireServerSession } from "@/server/auth/session";
import { normalizeRole } from "@/server/authz/permissions";
import { CrmShell } from "@/components/layout/crm-shell";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: ReactNode }) {
  const session = await requireServerSession();
  const rawUser = session.user as {
    id: string;
    name: string;
    email: string;
    role?: string;
  };

  const user = {
    id: rawUser.id,
    name: rawUser.name,
    email: rawUser.email,
    role: normalizeRole(rawUser.role),
  };

  return <CrmShell user={user}>{children}</CrmShell>;
}
