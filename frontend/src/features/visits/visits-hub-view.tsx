"use client";

import { useMemo, useState } from "react";
import {
  CalendarDays,
  CalendarPlus,
  Car,
  CheckCircle2,
  Clock,
  List,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Star,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import { useProjectsListQuery } from "@/features/inventory/queries";
import type { SiteVisitItem } from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";
import { useUpdateVisitOutcomeMutation, useVisitsList } from "./queries";
import { ScheduleVisitDialog } from "./schedule-visit-dialog";
import { VisitFeedbackDialog } from "./visit-feedback-dialog";
import { VisitsCalendar } from "./visits-calendar";

const OUTCOME_STYLE: Record<
  SiteVisitItem["outcome"],
  { label: string; variant: "default" | "success" | "warning" | "destructive" | "outline" }
> = {
  scheduled: { label: "Scheduled", variant: "default" },
  attended: { label: "Attended", variant: "success" },
  no_show: { label: "No-Show", variant: "destructive" },
  rescheduled: { label: "Rescheduled", variant: "warning" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function VisitsHubView() {
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [calendarScale, setCalendarScale] = useState<"week" | "month">("week");
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [projectFilter, setProjectFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<{
    id: string;
    leadName: string;
  } | null>(null);
  const [selectedVisit, setSelectedVisit] = useState<SiteVisitItem | null>(null);

  const projectsQuery = useProjectsListQuery();
  const visitsQuery = useVisitsList({
    projectId: projectFilter || undefined,
    outcome: outcomeFilter || undefined,
  });
  const outcomeMutation = useUpdateVisitOutcomeMutation();

  const items = useMemo(() => visitsQuery.data?.items ?? [], [visitsQuery.data]);
  const counts = visitsQuery.data?.countsByOutcome ?? {
    scheduled: 0,
    attended: 0,
    no_show: 0,
    rescheduled: 0,
    cancelled: 0,
  };

  const handleNavigate = (delta: number) => {
    if (delta === 0) {
      setAnchorDate(new Date());
      return;
    }
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (calendarScale === "week") {
        next.setDate(prev.getDate() + delta * 7);
      } else {
        next.setMonth(prev.getMonth() + delta);
      }
      return next;
    });
  };

  const handleOutcome = async (
    visit: SiteVisitItem,
    outcome: SiteVisitItem["outcome"],
  ) => {
    try {
      await outcomeMutation.mutateAsync({ id: visit.id, body: { outcome } });
      toast.success(
        outcome === "attended"
          ? `Marked ${visit.leadName} as Attended (Lead moved to Visited)`
          : outcome === "no_show"
            ? `Marked No-Show and created follow-up recovery task`
            : `Updated visit outcome to ${outcome}`,
      );
      setSelectedVisit(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update outcome");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Site Visits &amp; Pickup Schedule
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Coordinate slot capacity, chauffeur pickups, reminders, and post-visit buyer feedback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-border bg-card p-0.5">
            <Button
              type="button"
              size="sm"
              variant={viewMode === "calendar" ? "default" : "ghost"}
              onClick={() => setViewMode("calendar")}
            >
              <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
              Calendar
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === "list" ? "default" : "ghost"}
              onClick={() => setViewMode("list")}
            >
              <List className="mr-1.5 h-3.5 w-3.5" />
              List
            </Button>
          </div>
          <Button type="button" onClick={() => setScheduleOpen(true)}>
            <CalendarPlus className="mr-1.5 h-4 w-4" />
            Schedule Site Visit
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Scheduled", val: counts.scheduled, icon: Clock },
          { label: "Attended", val: counts.attended, icon: CheckCircle2 },
          { label: "No-Show", val: counts.no_show, icon: XCircle },
          { label: "Rescheduled", val: counts.rescheduled, icon: RefreshCw },
          { label: "Total Shown", val: items.length, icon: Users },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-border bg-card p-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{card.label}</span>
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 font-display text-xl font-bold text-foreground">
                {card.val}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            aria-label="Filter by project"
            className="w-48"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">All Projects</option>
            {(projectsQuery.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            aria-label="Filter by outcome"
            className="w-44"
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
          >
            <option value="">All Outcomes</option>
            <option value="scheduled">Scheduled</option>
            <option value="attended">Attended</option>
            <option value="no_show">No-Show</option>
            <option value="rescheduled">Rescheduled</option>
            <option value="cancelled">Cancelled</option>
          </NativeSelect>
        </div>

        {viewMode === "calendar" && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={calendarScale === "week" ? "secondary" : "outline"}
              onClick={() => setCalendarScale("week")}
            >
              Week View
            </Button>
            <Button
              type="button"
              size="sm"
              variant={calendarScale === "month" ? "secondary" : "outline"}
              onClick={() => setCalendarScale("month")}
            >
              Month View
            </Button>
          </div>
        )}
      </div>

      {/* Selected visit action drawer banner */}
      {selectedVisit && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/leads/${selectedVisit.leadId}`}
                  className="text-sm font-semibold text-foreground hover:underline"
                >
                  {selectedVisit.leadName}
                </Link>
                <span className="text-xs text-muted-foreground">
                  ({selectedVisit.leadPhone ?? "No phone"})
                </span>
                <Badge variant={OUTCOME_STYLE[selectedVisit.outcome].variant}>
                  {OUTCOME_STYLE[selectedVisit.outcome].label}
                </Badge>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {selectedVisit.projectName} · {formatDateTimeIN(selectedVisit.scheduledAt)} ·{" "}
                {selectedVisit.slotLabel} · Pickup: {selectedVisit.pickupPoint ?? "Direct"}
                {selectedVisit.groupTripId ? ` · Group ${selectedVisit.groupTripId}` : ""}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedVisit.outcome !== "attended" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleOutcome(selectedVisit, "attended")}
                >
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                  Mark Attended
                </Button>
              )}
              {selectedVisit.outcome === "scheduled" && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void handleOutcome(selectedVisit, "no_show")}
                >
                  Mark No-Show
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setFeedbackTarget({
                    id: selectedVisit.id,
                    leadName: selectedVisit.leadName,
                  })
                }
              >
                <MessageSquarePlus className="mr-1 h-3.5 w-3.5" />
                Add Feedback
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSelectedVisit(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      {visitsQuery.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : visitsQuery.isError ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {visitsQuery.error.message}
        </div>
      ) : viewMode === "calendar" ? (
        <VisitsCalendar
          visits={items}
          mode={calendarScale}
          anchorDate={anchorDate}
          onNavigate={handleNavigate}
          onSelectVisit={(v) => setSelectedVisit(v)}
        />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          No site visits match the current filters.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((visit) => {
            const st = OUTCOME_STYLE[visit.outcome];
            return (
              <div
                key={visit.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/leads/${visit.leadId}`}
                      className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {visit.leadName}
                    </Link>
                    <Badge variant={st.variant}>{st.label}</Badge>
                    <Badge variant="outline" className="text-[10px]">
                      Slot {visit.slotBookedCount}/{visit.capacity}
                    </Badge>
                    {visit.groupTripId && (
                      <Badge variant="secondary" className="text-[10px]">
                        Group: {visit.groupTripId}
                      </Badge>
                    )}
                    {visit.reminder24hSent && (
                      <Badge variant="outline" className="text-[10px]">
                        24h Reminder Sent
                      </Badge>
                    )}
                    {visit.reminder2hSent && (
                      <Badge variant="outline" className="text-[10px]">
                        2h Reminder Sent
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>{visit.projectName}</span>
                    <span>{formatDateTimeIN(visit.scheduledAt)}</span>
                    <span>{visit.slotLabel}</span>
                    {visit.pickupPoint && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {visit.pickupPoint}
                      </span>
                    )}
                    {visit.vehicleNotes && (
                      <span className="inline-flex items-center gap-1">
                        <Car className="h-3 w-3" />
                        {visit.vehicleNotes}
                      </span>
                    )}
                  </div>

                  {visit.feedback.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-foreground">
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                        <Star className="h-3 w-3 fill-current" />
                        {visit.feedback[0]?.rating}/5 ({visit.feedback[0]?.interestLevel})
                      </span>
                      {visit.feedback[0]?.notes && (
                        <span className="text-muted-foreground">
                          &ldquo;{visit.feedback[0].notes}&rdquo;
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {visit.outcome !== "attended" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleOutcome(visit, "attended")}
                    >
                      Mark Attended
                    </Button>
                  )}
                  {visit.outcome === "scheduled" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleOutcome(visit, "no_show")}
                    >
                      No-Show
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setFeedbackTarget({ id: visit.id, leadName: visit.leadName })
                    }
                  >
                    Feedback
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ScheduleVisitDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
      />

      <VisitFeedbackDialog
        visitId={feedbackTarget?.id ?? null}
        leadName={feedbackTarget?.leadName ?? ""}
        open={Boolean(feedbackTarget)}
        onOpenChange={(v) => {
          if (!v) setFeedbackTarget(null);
        }}
      />
    </div>
  );
}
