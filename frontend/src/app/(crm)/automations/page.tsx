import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Automations" };

export default function AutomationsPage() {
  return (
    <GuardedPlaceholder
      route="/automations"
      title="Automations"
      description="Rule-based assignment, SLA breach alerts, follow-up cadences, and hold auto-release."
      milestone="M6"
    />
  );
}
