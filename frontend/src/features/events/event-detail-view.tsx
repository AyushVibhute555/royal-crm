"use client";

import { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MapPin,
  QrCode,
  Ticket,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeIN, formatINR } from "@/lib/format";
import { EventQrDialog } from "./event-qr-dialog";
import {
  useEventDetail,
  useRegisterAttendeeMutation,
  useStaffCheckInMutation,
} from "./queries";

export function EventDetailView({ eventId }: { eventId: string }) {
  const detailQuery = useEventDetail(eventId);
  const registerMutation = useRegisterAttendeeMutation(eventId);
  const checkinMutation = useStaffCheckInMutation(eventId);

  const [attendeeName, setAttendeeName] = useState("");
  const [phone, setPhone] = useState("");
  const [qrInput, setQrInput] = useState("");
  const [qrDialog, setQrDialog] = useState<{
    title: string;
    subtitle?: string;
    path: string;
    prefix: string;
  } | null>(null);

  if (detailQuery.isLoading) {
    return <Skeleton className="h-96 w-full rounded-xl" />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
        {detailQuery.error?.message ?? "Event not found"}
      </div>
    );
  }

  const { event, registrations, checkinPath } = detailQuery.data;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attendeeName.trim() || !phone.trim()) return;
    try {
      const res = await registerMutation.mutateAsync({
        attendeeName: attendeeName.trim(),
        phone: phone.trim(),
      });
      toast.success(`Registered ${res.registration.attendeeName} (${res.registration.qrToken})`);
      setAttendeeName("");
      setPhone("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    }
  };

  const handleCheckIn = async (payload: { registrationId?: string; qrToken?: string }) => {
    try {
      const res = await checkinMutation.mutateAsync(payload);
      toast.success(
        res.alreadyCheckedIn
          ? `${res.registration.attendeeName} is already checked in`
          : `Checked in ${res.registration.attendeeName}`,
      );
      setQrInput("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Check-in failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/events"
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Events
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            {event.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {event.venue}, {event.city}
            </span>
            <span>·</span>
            <span>{formatDateTimeIN(event.startsAt)}</span>
            {event.landingPageSlug && (
              <>
                <span>·</span>
                <Link
                  href={event.landingPagePublished ? `/lp/${event.landingPageSlug}` : `/landing-pages`}
                  target={event.landingPagePublished ? "_blank" : undefined}
                  className="text-primary hover:underline"
                >
                  /lp/{event.landingPageSlug} ({event.landingPagePublished ? "Live" : "Draft"})
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setQrDialog({
                title: `${event.title} · Standee Check-In`,
                path: checkinPath,
                prefix: `event-${event.id.slice(0, 8)}`,
              })
            }
          >
            <QrCode className="mr-1.5 h-4 w-4" />
            Event Desk QR
          </Button>
          <Button asChild>
            <Link href={checkinPath} target="_blank">
              <ExternalLink className="mr-1.5 h-4 w-4" />
              Open Public Check-In
            </Link>
          </Button>
        </div>
      </div>

      {/* ROI Breakdown */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">Budget</div>
          <div className="mt-1 font-display text-lg font-bold">
            {formatINR(event.roi.budgetInr)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">Registrations</div>
          <div className="mt-1 font-display text-lg font-bold">
            {event.roi.registrationsCount} / {event.capacity}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">Checked-In</div>
          <div className="mt-1 font-display text-lg font-bold">
            {event.roi.checkedInCount}
            {event.roi.attendancePct !== null && (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                ({event.roi.attendancePct}%)
              </span>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">Cost / Attendee</div>
          <div className="mt-1 font-display text-lg font-bold">
            {event.roi.costPerAttendeeInr !== null
              ? formatINR(event.roi.costPerAttendeeInr)
              : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] text-muted-foreground">Visits / Bookings</div>
          <div className="mt-1 font-display text-lg font-bold">
            {event.roi.attributedVisitsCount} / {event.roi.attributedBookingsCount}
          </div>
        </div>
      </div>

      {/* Staff Check-In + Registration Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={(e) => void handleRegister(e)}
          className="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="h-4 w-4 text-primary" />
            Add Attendee Registration
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <Label htmlFor="reg-name" className="text-xs">
                Full Name
              </Label>
              <Input
                id="reg-name"
                placeholder="Karthik Reddy"
                value={attendeeName}
                onChange={(e) => setAttendeeName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="reg-phone" className="text-xs">
                Mobile Number
              </Label>
              <Input
                id="reg-phone"
                placeholder="+91 98450 00001"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          </div>
          <Button type="submit" size="sm" disabled={registerMutation.isPending}>
            {registerMutation.isPending ? "Adding..." : "Issue QR Ticket"}
          </Button>
        </form>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Ticket className="h-4 w-4 text-primary" />
            Fast Token Check-In
          </div>
          <div className="flex gap-2">
            <Input
              aria-label="Ticket QR token"
              placeholder="Enter QR token e.g. RIR-EVT-..."
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
            />
            <Button
              type="button"
              disabled={!qrInput.trim() || checkinMutation.isPending}
              onClick={() => void handleCheckIn({ qrToken: qrInput.trim() })}
            >
              Check In
            </Button>
          </div>
        </div>
      </div>

      {/* Attendee Roster */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-3 text-sm font-semibold">
          Attendee Roster ({registrations.length})
        </div>
        {registrations.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No attendees registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Attendee</th>
                  <th className="px-4 py-2.5 font-medium">Phone</th>
                  <th className="px-4 py-2.5 font-medium">Ticket Token</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {registrations.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {r.leadId ? (
                        <Link href={`/leads/${r.leadId}`} className="hover:underline">
                          {r.attendeeName}
                        </Link>
                      ) : (
                        r.attendeeName
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-muted-foreground">
                      {r.phoneDisplay}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{r.qrToken}</td>
                    <td className="px-4 py-2.5">
                      {r.checkedInAt ? (
                        <Badge variant="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Checked In
                        </Badge>
                      ) : (
                        <Badge variant="outline">Registered</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setQrDialog({
                              title: `${r.attendeeName} · Pass ${r.qrToken}`,
                              subtitle: "Attendee self check-in QR pass",
                              path: `${checkinPath}?token=${encodeURIComponent(r.qrToken)}`,
                              prefix: `ticket-${r.qrToken}`,
                            })
                          }
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </Button>
                        {!r.checkedInAt && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleCheckIn({ registrationId: r.id })}
                          >
                            Check In
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <EventQrDialog
        open={Boolean(qrDialog)}
        onOpenChange={(open) => {
          if (!open) setQrDialog(null);
        }}
        title={qrDialog?.title ?? "Event QR"}
        subtitle={qrDialog?.subtitle}
        checkinPath={qrDialog?.path ?? checkinPath}
        filePrefix={qrDialog?.prefix ?? "event-qr"}
      />
    </div>
  );
}
