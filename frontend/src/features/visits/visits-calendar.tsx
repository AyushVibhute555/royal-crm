"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, MapPin, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SiteVisitItem } from "@/lib/api-client";

const OUTCOME_BADGE: Record<
  SiteVisitItem["outcome"],
  { label: string; variant: "default" | "success" | "warning" | "destructive" | "outline" }
> = {
  scheduled: { label: "Scheduled", variant: "default" },
  attended: { label: "Attended", variant: "success" },
  no_show: { label: "No-Show", variant: "destructive" },
  rescheduled: { label: "Rescheduled", variant: "warning" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

function getIstDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function getWeekDays(anchor: Date): Date[] {
  const d = new Date(anchor);
  const day = d.getDay();
  const diffToMon = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diffToMon);
  return Array.from({ length: 7 }, (_, i) => {
    const item = new Date(d);
    item.setDate(d.getDate() + i);
    return item;
  });
}

function getMonthGrid(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startDay = first.getDay();
  const offset = startDay === 0 ? 6 : startDay - 1;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);
  return Array.from({ length: 35 }, (_, i) => {
    const item = new Date(start);
    item.setDate(start.getDate() + i);
    return item;
  });
}

export function VisitsCalendar({
  visits,
  mode,
  anchorDate,
  onNavigate,
  onSelectVisit,
}: {
  visits: SiteVisitItem[];
  mode: "week" | "month";
  anchorDate: Date;
  onNavigate: (delta: number) => void;
  onSelectVisit: (visit: SiteVisitItem) => void;
}) {
  const byDay = useMemo(() => {
    const map = new Map<string, SiteVisitItem[]>();
    for (const v of visits) {
      const key = v.istDate || getIstDateKey(v.scheduledAt);
      const list = map.get(key) ?? [];
      list.push(v);
      map.set(key, list);
    }
    return map;
  }, [visits]);

  const days = useMemo(
    () => (mode === "week" ? getWeekDays(anchorDate) : getMonthGrid(anchorDate)),
    [mode, anchorDate],
  );

  const headerLabel =
    mode === "week"
      ? `${days[0]?.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${days[6]?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
      : anchorDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const todayKey = getIstDateKey(new Date());

  return (
    <div
      className="rounded-xl border border-border bg-card shadow-xs"
      data-testid="visits-calendar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="text-sm font-semibold text-foreground">{headerLabel}</div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Previous period"
            onClick={() => onNavigate(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigate(0)}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Next period"
            onClick={() => onNavigate(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-border bg-muted/30 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-7 divide-y sm:divide-x sm:divide-y-0 border-border">
        {days.map((day, idx) => {
          const key = getIstDateKey(day);
          const dayVisits = byDay.get(key) ?? [];
          const isCurrentMonth = day.getMonth() === anchorDate.getMonth();
          const isToday = key === todayKey;

          return (
            <div
              key={`${key}-${idx}`}
              className={`min-h-[110px] border-b border-border p-2 ${
                mode === "month" && !isCurrentMonth ? "bg-muted/20 opacity-70" : ""
              } ${isToday ? "bg-primary/5" : ""}`}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span
                  className={`text-xs font-semibold ${
                    isToday
                      ? "rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground"
                      : "text-foreground"
                  }`}
                >
                  {day.getDate()}
                </span>
                {dayVisits.length > 0 && (
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {dayVisits.length} trip{dayVisits.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                {dayVisits.slice(0, mode === "week" ? 6 : 3).map((v) => {
                  const badge = OUTCOME_BADGE[v.outcome];
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectVisit(v)}
                      className="w-full rounded border border-border bg-background p-1.5 text-left transition-colors hover:border-primary/50 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-semibold text-foreground">
                          {v.leadName}
                        </span>
                        <Badge variant={badge.variant} className="h-4 px-1 text-[9px]">
                          {badge.label}
                        </Badge>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                        {v.slotLabel.split(" ")[0]} · {v.projectName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        {v.pickupPoint && (
                          <span className="inline-flex items-center gap-0.5 truncate">
                            <MapPin className="h-2.5 w-2.5" />
                            {v.pickupPoint}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5">
                          <Users className="h-2.5 w-2.5" />
                          {v.slotBookedCount}/{v.capacity}
                        </span>
                      </div>
                    </button>
                  );
                })}
                {dayVisits.length > (mode === "week" ? 6 : 3) && (
                  <div className="text-center text-[10px] font-medium text-primary">
                    +{dayVisits.length - (mode === "week" ? 6 : 3)} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
