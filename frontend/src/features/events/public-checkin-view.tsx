"use client";

import { useState } from "react";
import { Calendar, CheckCircle2, MapPin, QrCode, Search, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  PublicCheckinConfirmResponse,
  PublicCheckinLookupResponse,
  PublicEventInfoResponse,
} from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";

export function PublicCheckinView({
  event,
  initialToken,
}: {
  event: PublicEventInfoResponse;
  initialToken?: string;
}) {
  const [query, setQuery] = useState(initialToken ?? "");
  const [matches, setMatches] = useState<PublicCheckinLookupResponse["matches"] | null>(
    null,
  );
  const [confirmed, setConfirmed] = useState<PublicCheckinConfirmResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 3) {
      setErrorMsg("Enter at least 3 characters (name, last 4 phone digits, or QR code)");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setConfirmed(null);
    try {
      const res = await fetch(`/api/public/checkin/${event.id}/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
      });
      const json = (await res.json()) as PublicCheckinLookupResponse & {
        message?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.message ?? "Could not look up registration");
        return;
      }
      setMatches(json.matches);
    } catch {
      setErrorMsg("Network error while searching registrations");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (payload: {
    registrationId?: string;
    qrToken?: string;
  }) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/public/checkin/${event.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as PublicCheckinConfirmResponse & {
        message?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.message ?? "Check-in failed");
        return;
      }
      setConfirmed(json);
    } catch {
      setErrorMsg("Network error while confirming check-in");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-8 text-stone-900">
      <div className="mx-auto max-w-md space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="space-y-1.5 border-b border-stone-200 pb-4">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="outline" className="border-emerald-700/30 bg-emerald-50 text-emerald-800">
              <QrCode className="mr-1 h-3 w-3" />
              Event Check-In Desk
            </Badge>
            <span className="text-[11px] font-medium text-stone-500">
              Royal Infra Realty
            </span>
          </div>
          <h1 className="font-display text-xl font-bold text-stone-900">
            {event.title}
          </h1>
          <div className="space-y-1 text-xs text-stone-600">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>
                {event.venue}, {event.city}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>{formatDateTimeIN(event.startsAt)}</span>
            </div>
          </div>
        </div>

        {confirmed ? (
          <div
            className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center"
            data-testid="public-checkin-confirmed"
          >
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <div className="text-base font-bold text-emerald-950">
              {confirmed.alreadyCheckedIn ? "Already Checked In" : "Welcome! Check-In Confirmed"}
            </div>
            <div className="text-sm font-medium text-emerald-900">
              {confirmed.attendeeName}
            </div>
            <div className="font-mono text-xs text-emerald-800">
              {confirmed.phoneMasked}
            </div>
            <div className="text-[11px] text-emerald-700">
              Recorded at {formatDateTimeIN(confirmed.checkedInAt)}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => {
                setConfirmed(null);
                setMatches(null);
                setQuery("");
              }}
            >
              Check In Another Guest
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {initialToken && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-2">
                <div className="font-medium text-emerald-950">
                  Ticket Token Detected: <span className="font-mono">{initialToken}</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleConfirm({ qrToken: initialToken })}
                >
                  Confirm Check-In for This Pass
                </Button>
              </div>
            )}

            <form onSubmit={(e) => void handleLookup(e)} className="space-y-2.5">
              <Label htmlFor="checkin-lookup-input" className="text-xs font-semibold">
                Find Your Registration
              </Label>
              <div className="flex gap-2">
                <Input
                  id="checkin-lookup-input"
                  placeholder="Name, last 4 phone digits, or RIR-EVT-..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  required
                />
                <Button type="submit" disabled={busy}>
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </form>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            {matches !== null && (
              <div className="space-y-2">
                {matches.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500">
                    No matching pass found. Ask the reception desk to add your walk-in pass.
                  </p>
                ) : (
                  matches.map((m) => (
                    <div
                      key={m.registrationId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 p-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-stone-900">
                          {m.attendeeName}
                        </div>
                        <div className="font-mono text-stone-500">{m.phoneMasked}</div>
                      </div>
                      {m.checkedInAt ? (
                        <Badge variant="success">Checked In</Badge>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void handleConfirm({ registrationId: m.registrationId })
                          }
                        >
                          Check In
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {event.reraLine && (
          <div className="flex items-start gap-1.5 border-t border-stone-200 pt-3 text-[11px] text-stone-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>{event.reraLine}</span>
          </div>
        )}
      </div>
    </div>
  );
}
