import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Leads" };

export default function LeadsPage() {
  return (
    <ModulePlaceholder
      title="Leads"
      description="Server-paginated lead directory, deduplication, masking, and CSV workflows."
      milestone="M2"
    />
  );
}
