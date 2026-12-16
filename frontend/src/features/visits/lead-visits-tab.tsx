"use client";

import { useState } from "react";
import {
  CalendarPlus,
  Car,
  CheckCircle2,
  MapPin,
  MessageSquarePlus,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SiteVisitItem } from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";
import { useLeadVisits, useUpdateVisitOutcomeMutation } from "./queries";
import { ScheduleVisitDialog } from "./schedule-visit-dialog";
import { VisitFeedbackDialog } from "./visit-feedback-dialog";

export function LeadVisitsTab({
  leadId,
  leadName,
}: {
  leadId: string;
  leadName: string;
}) {
  const visitsQuery = useLeadVisits(leadId);
  const outcomeMutation = useUpdateVisitOutcomeMutation();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [feedbackVisitId, setFeedbackVisitId] = useState<string | null>(null);

  const handleOutcome = async (
    visit: SiteVisitItem,
    outcome: SiteVisitItem["outcome"],
  ) => {
    try {
      await outcomeMutation.mutateAsync({ id: visit.id, body: { outcome } });
      toast.success(`Site visit marked ${outcome}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update visit");
    }
  };

  if (visitsQuery.isLoading) {
    return <Skeleton className="h-44 w-full rounded-md" />;
  }

  if (visitsQuery.isError) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-xs text-destructive">
        {visitsQuery.error.message}
      </div>
    );
  }

  const items = visitsQuery.data?.items ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium text-muted-foreground">
          {items.length} site visit{items.length === 1 ? "" : "s"} recorded
        </div>
        <Button type="button" size="sm" onClick={() => setScheduleOpen(true)}>
          <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />
          Schedule Visit
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
          No site visits scheduled yet for {leadName}.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((v) => (
            <div
              key={v.id}
              className="rounded-lg border border-border bg-card p-3 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">
                    {v.projectName}
                  </span>
                  <Badge variant="outline" className="capitalize">
                    {v.outcome.replace("_", " ")}
                  </Badge>
                  <span className="text-muted-foreground">
                    {formatDateTimeIN(v.scheduledAt)} · {v.slotLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {v.outcome !== "attended" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => void handleOutcome(v, "attended")}
                    >
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      Attended
                    </Button>
                  )}
                  {v.outcome === "scheduled" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => void handleOutcome(v, "no_show")}
                    >
                      No-Show
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setFeedbackVisitId(v.id)}
                  >
                    <MessageSquarePlus className="mr-1 h-3 w-3" />
                    Feedback
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                {v.pickupPoint && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    Pickup: {v.pickupPoint}
                  </span>
                )}
                {v.vehicleNotes && (
                  <span className="inline-flex items-center gap-1">
                    <Car className="h-3 w-3" />
                    {v.vehicleNotes}
                  </span>
                )}
                {v.groupTripId && <span>Group: {v.groupTripId}</span>}
              </div>

              {v.feedback.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded border border-border bg-muted/30 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                      <Star className="h-3 w-3 fill-current" />
                      {fb.rating}/5
                    </span>
                    <span className="capitalize">Interest: {fb.interestLevel}</span>
                    {fb.submittedByName && (
                      <span className="text-muted-foreground">
                        by {fb.submittedByName}
                      </span>
                    )}
                  </div>
                  {fb.notes && <p className="mt-0.5 text-muted-foreground">{fb.notes}</p>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <ScheduleVisitDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        defaultLeadId={leadId}
        defaultLeadName={leadName}
      />

      <VisitFeedbackDialog
        visitId={feedbackVisitId}
        leadName={leadName}
        open={Boolean(feedbackVisitId)}
        onOpenChange={(open) => {
          if (!open) setFeedbackVisitId(null);
        }}
      />
    </div>
  );
}
