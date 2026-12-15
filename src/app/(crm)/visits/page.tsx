import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Site Visits" };

export default function VisitsPage() {
  return (
    <GuardedPlaceholder
      route="/visits"
      title="Site Visits"
      description="Visit calendar, pickup slots, group trips, reminders, and post-visit feedback."
      milestone="M7"
    />
  );
}
