"use client";

import { ConversationThreadPane } from "./conversation-thread-pane";
import { useLeadConversationQuery } from "./queries";

export function LeadConversationTab({
  leadId,
  userRole,
}: {
  leadId: string;
  userRole: string;
}) {
  const query = useLeadConversationQuery(leadId);

  return (
    <div className="h-[540px] overflow-hidden rounded-md border border-border">
      <ConversationThreadPane
        detail={query.data}
        dataUpdatedAt={query.dataUpdatedAt}
        isLoading={query.isLoading}
        isError={query.isError}
        errorMessage={query.error?.message}
        userRole={userRole}
      />
    </div>
  );
}
