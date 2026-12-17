import { fetchServerSession } from "@/lib/server-api";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { SettingsWorkspace } from "@/features/settings/settings-workspace";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await fetchServerSession();
  const role = session?.user.role;
  if (role === "agent" || role === "marketing") {
    return <AccessRestricted role={role} area="Settings" />;
  }
  if (role !== "owner_admin" && role !== "manager") {
    return <AccessRestricted role={role ?? "unknown"} area="Settings" />;
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Team, templates, assignment, public capture and read-only operational values.</p>
      </div>
      <SettingsWorkspace role={role} />
    </div>
  );
}
