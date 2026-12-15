import type { ReactNode } from "react";
import { requireServerSession } from "@/server/auth/session";
import { CrmShell } from "@/components/layout/crm-shell";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: ReactNode }) {
  const session = await requireServerSession();

  const user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: (session.user as { role?: string }).role ?? "agent",
  };

  return <CrmShell user={user}>{children}</CrmShell>;
}
