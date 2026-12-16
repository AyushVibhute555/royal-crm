"use client";

import { useState } from "react";
import { AlertCircle, Eye, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { IntegrationEventItem } from "@/lib/api-client";
import { formatDateTimeIN, formatNumberIN } from "@/lib/format";
import {
  useIntegrationEventsQuery,
  useReplayIntegrationEventMutation,
  useUpdateRetentionMutation,
} from "./queries";

function statusBadge(status: IntegrationEventItem["status"]) {
  switch (status) {
    case "processed":
      return (
        <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
          Processed
        </Badge>
      );
    case "duplicate":
      return <Badge variant="secondary">Duplicate</Badge>;
    case "failed":
      return <Badge variant="destructive">Failed</Badge>;
    default:
      return <Badge variant="outline">Received</Badge>;
  }
}

export function EventsLogTab({ userRole }: { userRole: string }) {
  const [provider, setProvider] = useState<
    "" | "meta_leads" | "linkedin_leads" | "whatsapp_cloud"
  >("");
  const [status, setStatus] = useState<
    "" | "received" | "processed" | "duplicate" | "failed"
  >("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedEvent, setSelectedEvent] =
    useState<IntegrationEventItem | null>(null);
  const [retentionInput, setRetentionInput] = useState<string>("");

  const query = useIntegrationEventsQuery({
    ...(provider ? { provider } : {}),
    ...(status ? { status } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    page: 1,
  });

  const replayMutation = useReplayIntegrationEventMutation();
  const retentionMutation = useUpdateRetentionMutation();

  const handleReplay = async (item: IntegrationEventItem) => {
    try {
      const res = await replayMutation.mutateAsync(item.id);
      toast.success(res.note);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Replay failed");
    }
  };

  const handleSaveRetention = async () => {
    const parsed = Number(retentionInput || query.data?.retentionDays || 90);
    if (!Number.isInteger(parsed) || parsed < 7 || parsed > 365) {
      toast.error("Retention window must be between 7 and 365 days");
      return;
    }
    try {
      const res = await retentionMutation.mutateAsync(parsed);
      toast.success(`Webhook payload retention updated to ${res.retentionDays} days`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-destructive">
          <AlertCircle className="size-4" />
          <span>{query.error.message}</span>
        </CardContent>
      </Card>
    );
  }

  const data = query.data!;

  return (
    <div className="space-y-4">
      {/* Status count strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Processed</div>
            <div className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {formatNumberIN(data.statusCounts.processed)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Duplicate (Idempotent)</div>
            <div className="mt-1 text-2xl font-semibold">
              {formatNumberIN(data.statusCounts.duplicate)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Failed (Replayable)</div>
            <div className="mt-1 text-2xl font-semibold text-destructive">
              {formatNumberIN(data.statusCounts.failed)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Payload Retention</div>
            <div className="mt-1 text-2xl font-semibold">
              {data.retentionDays} days
            </div>
          </CardContent>
        </Card>
      </div>

      {data.payloadsRedactedForRole ? (
        <Card data-testid="marketing-events-redacted-notice">
          <CardContent className="flex items-start gap-3 py-6 text-sm text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <p className="font-medium text-foreground">
                Status Counts Only for Marketing Role
              </p>
              <p className="mt-1 text-xs">
                Raw webhook payloads and individual event replay controls contain prospect identifiers and are restricted to Owner/Admin and Sales Managers.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-base">Recent Webhook Events</CardTitle>
                {userRole === "owner_admin" && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Purge after (days):</span>
                    <Input
                      type="number"
                      min={7}
                      max={365}
                      className="h-8 w-20 text-xs"
                      value={retentionInput || String(data.retentionDays)}
                      onChange={(e) => setRetentionInput(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retentionMutation.isPending}
                      onClick={handleSaveRetention}
                    >
                      Save Retention
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <select
                  aria-label="Filter by provider"
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  value={provider}
                  onChange={(e) =>
                    setProvider(
                      e.target.value as
                        | ""
                        | "meta_leads"
                        | "linkedin_leads"
                        | "whatsapp_cloud",
                    )
                  }
                >
                  <option value="">All Providers</option>
                  <option value="meta_leads">Meta Lead Ads</option>
                  <option value="linkedin_leads">LinkedIn Lead Gen</option>
                  <option value="whatsapp_cloud">WhatsApp Cloud API</option>
                </select>
                <select
                  aria-label="Filter by status"
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value as
                        | ""
                        | "received"
                        | "processed"
                        | "duplicate"
                        | "failed",
                    )
                  }
                >
                  <option value="">All Statuses</option>
                  <option value="processed">Processed</option>
                  <option value="failed">Failed</option>
                  <option value="duplicate">Duplicate</option>
                  <option value="received">Received</option>
                </select>
                <Input
                  type="date"
                  aria-label="From date"
                  className="h-8 w-36 text-xs"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
                <Input
                  type="date"
                  aria-label="To date"
                  className="h-8 w-36 text-xs"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {data.items.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No webhook events match the selected filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Provider</th>
                        <th className="px-4 py-2.5 font-medium">Event Key</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 font-medium">Received (IST)</th>
                        <th className="px-4 py-2.5 font-medium">Replays</th>
                        <th className="px-4 py-2.5 font-medium">Error</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.items.map((item) => (
                        <tr key={item.id} data-testid={`integration-event-row-${item.eventKey}`}>
                          <td className="px-4 py-2.5 font-medium">
                            {item.provider}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">
                            {item.eventKey}
                          </td>
                          <td className="px-4 py-2.5">{statusBadge(item.status)}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {formatDateTimeIN(item.receivedAt)}
                          </td>
                          <td className="px-4 py-2.5">{item.replayCount}</td>
                          <td className="max-w-[220px] truncate px-4 py-2.5 text-destructive">
                            {item.error ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => setSelectedEvent(item)}
                              >
                                <Eye className="mr-1 size-3.5" />
                                Payload
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                disabled={replayMutation.isPending}
                                onClick={() => handleReplay(item)}
                              >
                                <RefreshCw className="mr-1 size-3.5" />
                                Replay
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Dialog
            open={Boolean(selectedEvent)}
            onOpenChange={(open) => {
              if (!open) setSelectedEvent(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Masked Webhook Payload</DialogTitle>
                <DialogDescription>
                  Phone numbers and email addresses are masked server-side before returning webhook event payloads.
                </DialogDescription>
              </DialogHeader>
              {selectedEvent && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/40 px-3 py-2">
                    <span className="font-mono">{selectedEvent.eventKey}</span>
                    {statusBadge(selectedEvent.status)}
                  </div>
                  {selectedEvent.error && (
                    <div className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
                      {selectedEvent.error}
                    </div>
                  )}
                  <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-3 font-mono text-[11px]">
                    {JSON.stringify(selectedEvent.payload, null, 2)}
                  </pre>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
