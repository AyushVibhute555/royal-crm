import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";
import { DemoSchedulerPanel } from "@/features/automations/demo-scheduler-panel";
import { DemoSimulateReplyPanel } from "@/features/inbox/demo-simulate-reply-panel";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Demo Control" };

export default async function DemoControlPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }
  const role = normalizeRole(session.user.role);
  if (role !== "owner_admin") {
    return <AccessRestricted role={role} area="Demo Control Panel" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Demo Control Panel
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Owner-only demo controls. Inbox reply simulator is active in M5a; time scaling, agent-resigns, and Presenter mode arrive in M10.
        </p>
      </div>

      <DemoSchedulerPanel />

      <DemoSimulateReplyPanel />

      <GuardedPlaceholder
        route="/demo-control"
        title="Full Demo Control Suite (M10)"
        description="Time scaling, agent resigns bulk revoke, reset & reseed wizard, and 6-step Presenter checklist arrive in M10."
        milestone="M10"
      />
    </div>
  );
}
