import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Inbox" };

export default function InboxPage() {
  return (
    <GuardedPlaceholder
      route="/inbox"
      title="Inbox"
      description="Three-pane WhatsApp, Instagram, and Messenger inbox with 24-hour window and RERA guards."
      milestone="M5"
    />
  );
}
