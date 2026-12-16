"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import type { LeadOptionsResponse } from "@/lib/api-client";
import { LeadDetailView } from "./lead-detail-view";

interface LeadDetailDrawerProps {
  leadId: string | null;
  onClose: () => void;
  options?: LeadOptionsResponse;
  isAgent: boolean;
}

export function LeadDetailDrawer({
  leadId,
  onClose,
  options,
  isAgent,
}: LeadDetailDrawerProps) {
  return (
    <Sheet open={Boolean(leadId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto bg-background p-5 text-foreground sm:max-w-2xl"
      >
        <div className="mb-4 flex items-center justify-between pr-8">
          <div>
            <SheetTitle className="font-display text-base font-semibold">
              Lead quick-view
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Manage stage, follow-ups, reveal log, and duplicates.
            </SheetDescription>
          </div>
          {leadId && (
            <Link
              href={`/leads/${leadId}`}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
            >
              Full page
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>

        {leadId && (
          <LeadDetailView
            leadId={leadId}
            options={options}
            isAgent={isAgent}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
