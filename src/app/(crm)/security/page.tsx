import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Security Centre" };

export default function SecurityPage() {
  return (
    <ModulePlaceholder
      title="Security & Privacy Centre"
      description="Role permission matrix, active sessions, immutable audit log, consent ledger, and anonymisation."
      milestone="M9"
    />
  );
}
