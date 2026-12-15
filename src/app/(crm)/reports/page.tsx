import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <GuardedPlaceholder
      route="/reports"
      title="Reports & Analytics"
      description="Marketing ROI, funnel conversion, agent leaderboard, and locality demand charts."
      milestone="M8"
    />
  );
}
