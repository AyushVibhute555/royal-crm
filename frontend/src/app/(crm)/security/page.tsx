import { fetchServerSession } from "@/lib/server-api";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { SecurityWorkspace } from "@/features/security/security-workspace";

export const metadata = { title: "Security Centre" };

export default async function SecurityPage() {
  const session = await fetchServerSession();
  const role = session?.user.role;
  if (role === "agent" || role === "marketing") {
    return <AccessRestricted role={role} area="the Security Centre" />;
  }
  if (role !== "owner_admin" && role !== "manager") {
    return <AccessRestricted role={role ?? "unknown"} area="the Security Centre" />;
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Security &amp; Privacy Centre</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sessions, audit evidence, consent, data requests and security policy.</p>
      </div>
      <SecurityWorkspace role={role} />
    </div>
  );
}
