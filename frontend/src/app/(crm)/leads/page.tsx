import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Leads" };

export default function LeadsPage() {
  return (
    <GuardedPlaceholder
      route="/leads"
      title="Leads"
      description="Server-paginated lead directory, deduplication, masking, and CSV workflows."
      milestone="M2"
    />
  );
}
