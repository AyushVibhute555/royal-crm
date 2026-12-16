import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { LandingPagesWorkspace } from "@/features/landing-pages/landing-pages-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Landing Pages" };

export default async function LandingPagesPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Landing Pages" />;
  }

  return <LandingPagesWorkspace />;
}
