import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { InboxWorkspace } from "@/features/inbox/inbox-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Inbox" };

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ conversationId?: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "marketing") {
    return <AccessRestricted role={role} area="Inbox" />;
  }

  const sp = await searchParams;
  return (
    <InboxWorkspace
      userRole={role}
      initialConversationId={sp.conversationId ?? null}
    />
  );
}
