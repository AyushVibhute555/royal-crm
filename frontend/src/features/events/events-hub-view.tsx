"use client";

import { useState } from "react";
import {
  ArrowRight,
  CalendarHeart,
  ExternalLink,
  MapPin,
  Plus,
  QrCode,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeIN, formatINR } from "@/lib/format";
import { CreateEventDialog } from "./create-event-dialog";
import { EventQrDialog } from "./event-qr-dialog";
import { useEventsList } from "./queries";

export function EventsHubView() {
  const eventsQuery = useEventsList();
  const [createOpen, setCreateOpen] = useState(false);
  const [qrTarget, setQrTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const items = eventsQuery.data?.items ?? [];

  const totalRegs = items.reduce((acc, e) => acc + e.roi.registrationsCount, 0);
  const totalCheckedIn = items.reduce((acc, e) => acc + e.roi.checkedInCount, 0);
  const totalBookings = items.reduce((acc, e) => acc + e.roi.attributedBookingsCount, 0);
  const totalBudget = items.reduce((acc, e) => acc + e.roi.budgetInr, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Events &amp; Property Expos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track exhibition RSVPs, QR desk check-ins, auto-created RSVP landing pages, and event ROI.
          </p>
        </div>

        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Event
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Events</span>
            <CalendarHeart className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 font-display text-xl font-bold text-foreground">
            {items.length}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Registrations / Check-Ins</span>
            <Users className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 font-display text-xl font-bold text-foreground">
            {totalRegs} / {totalCheckedIn}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Attributed Bookings</span>
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 font-display text-xl font-bold text-foreground">
            {totalBookings}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Event Budget</span>
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 font-display text-xl font-bold text-foreground">
            {formatINR(totalBudget)}
          </div>
        </div>
      </div>

      {/* List */}
      {eventsQuery.isLoading ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : eventsQuery.isError ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {eventsQuery.error.message}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          No property expos or events created yet. Click <strong>New Event</strong> to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {items.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/events/${ev.id}`}
                      className="font-display text-lg font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {ev.title}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {ev.venue}, {ev.city}
                      </span>
                      <span>·</span>
                      <span>{formatDateTimeIN(ev.startsAt)}</span>
                    </div>
                  </div>
                  <Badge variant={ev.roi.attendancePct !== null ? "secondary" : "outline"}>
                    {ev.roi.attendancePct !== null
                      ? `${ev.roi.attendancePct}% turnout`
                      : "Upcoming / 0 RSVPs"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {ev.projectName && <Badge variant="outline">{ev.projectName}</Badge>}
                  {ev.campaignName && <Badge variant="outline">{ev.campaignName}</Badge>}
                  {ev.landingPageSlug && (
                    <Badge variant={ev.landingPagePublished ? "success" : "warning"}>
                      LP: /lp/{ev.landingPageSlug} ({ev.landingPagePublished ? "Live" : "Draft"})
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 rounded-lg border border-border bg-muted/25 p-2.5 text-xs">
                  <div>
                    <div className="text-[10px] text-muted-foreground">RSVPs</div>
                    <div className="font-semibold">
                      {ev.roi.registrationsCount}/{ev.capacity}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Checked-In</div>
                    <div className="font-semibold">{ev.roi.checkedInCount}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Cost / Reg</div>
                    <div className="font-semibold">
                      {ev.roi.costPerRegistrationInr !== null
                        ? formatINR(ev.roi.costPerRegistrationInr)
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Bookings</div>
                    <div className="font-semibold">{ev.roi.attributedBookingsCount}</div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setQrTarget({ id: ev.id, title: ev.title })}
                  >
                    <QrCode className="mr-1.5 h-3.5 w-3.5" />
                    Check-In QR
                  </Button>
                  <Button asChild type="button" size="sm" variant="ghost">
                    <Link href={`/checkin/${ev.id}`} target="_blank">
                      <ExternalLink className="mr-1 h-3.5 w-3.5" />
                      Public Desk
                    </Link>
                  </Button>
                </div>

                <Button asChild size="sm">
                  <Link href={`/events/${ev.id}`}>
                    Manage &amp; ROI
                    <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateEventDialog open={createOpen} onOpenChange={setCreateOpen} />

      <EventQrDialog
        open={Boolean(qrTarget)}
        onOpenChange={(open) => {
          if (!open) setQrTarget(null);
        }}
        title={qrTarget?.title ?? "Event Check-In"}
        checkinPath={qrTarget ? `/checkin/${qrTarget.id}` : "/checkin"}
        filePrefix={`event-checkin-${qrTarget?.id.slice(0, 8) ?? "qr"}`}
      />
    </div>
  );
}
