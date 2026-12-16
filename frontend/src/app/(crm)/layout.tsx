import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { fetchServerSession } from "@/lib/server-api";
import { normalizeRole } from "@/lib/permissions";
import { CrmProviders } from "@/components/providers";
import { CrmShell } from "@/components/layout/crm-shell";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: ReactNode }) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: normalizeRole(session.user.role),
  };

  return (
    <CrmProviders>
      <CrmShell user={user}>{children}</CrmShell>
    </CrmProviders>
  );
}
