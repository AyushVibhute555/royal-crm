import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Automations" };

export default function AutomationsPage() {
  return (
    <ModulePlaceholder
      title="Automations"
      description="Rule-based assignment, SLA breach alerts, follow-up cadences, and hold auto-release."
      milestone="M6"
    />
  );
}
