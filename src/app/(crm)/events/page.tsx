import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <GuardedPlaceholder
      route="/events"
      title="Events"
      description="Marketing property expos, QR check-ins, and per-event ROI tracking."
      milestone="M7"
    />
  );
}
