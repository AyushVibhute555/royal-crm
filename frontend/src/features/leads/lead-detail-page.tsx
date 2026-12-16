"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { LeadDetailView } from "./lead-detail-view";
import { useLeadOptionsQuery } from "./queries";

interface LeadDetailPageClientProps {
  leadId: string;
  userRole: string;
}

export function LeadDetailPageClient({
  leadId,
  userRole,
}: LeadDetailPageClientProps) {
  const optionsQuery = useLeadOptionsQuery();
  const isAgent = userRole === "agent";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          href="/leads"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Leads
        </Link>
      </div>

      <LeadDetailView
        leadId={leadId}
        options={optionsQuery.data}
        isAgent={isAgent}
      />
    </div>
  );
}
