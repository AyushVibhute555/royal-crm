import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Security Centre" };

export default function SecurityPage() {
  return (
    <GuardedPlaceholder
      route="/security"
      title="Security & Privacy Centre"
      description="Role permission matrix, active sessions, immutable audit log, consent ledger, and anonymisation."
      milestone="M9"
    />
  );
}
