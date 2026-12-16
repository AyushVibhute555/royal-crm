"use client";

import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import { formatIndianCompact, formatNumberIN, formatPaiseINR } from "@/lib/format";
import {
  useCampaignDetailQuery,
  useCampaignPerformanceQuery,
  useCreateCreativeMutation,
} from "./queries";
import { UtmBuilderCard } from "./utm-builder-card";

export function CampaignDetailWorkspace({ campaignId }: { campaignId: string }) {
  const [creativeOpen, setCreativeOpen] = useState(false);
  const [crName, setCrName] = useState("");
  const [crFormat, setCrFormat] = useState<"image" | "video" | "carousel" | "text">("image");
  const [crHeadline, setCrHeadline] = useState("");
  const [crLanguage, setCrLanguage] = useState<"en" | "kn" | "hi">("en");
  const [crExternalId, setCrExternalId] = useState("");

  const detailQuery = useCampaignDetailQuery(campaignId);
  const perfQuery = useCampaignPerformanceQuery({ campaignId });
  const createCreative = useCreateCreativeMutation(campaignId);

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
        {detailQuery.error?.message ?? "Campaign not found"}
      </div>
    );
  }

  const { campaign, creatives, recentSpend } = detailQuery.data;
  const totals = perfQuery.data?.totals;

  const handleAddCreative = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createCreative.mutateAsync({
        name: crName.trim(),
        format: crFormat,
        headline: crHeadline.trim(),
        language: crLanguage,
        externalId: crExternalId.trim() || null,
      });
      toast.success("Creative added");
      setCrName("");
      setCrHeadline("");
      setCrExternalId("");
      setCreativeOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add creative");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Campaigns
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-foreground">
              {campaign.name}
            </h1>
            <Badge variant="outline">{campaign.channel}</Badge>
            <Badge variant="secondary">{campaign.status}</Badge>
          </div>
          <div className="text-xs text-muted-foreground">
            utm_key:{" "}
            <span className="font-mono text-foreground">{campaign.utmKey}</span>{" "}
            • Budget {formatIndianCompact(campaign.budgetInr)}
            {campaign.externalId ? ` • External ID: ${campaign.externalId}` : ""}
          </div>
        </div>

        <Button type="button" onClick={() => setCreativeOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Creative
        </Button>
      </div>

      {totals && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="text-xs text-muted-foreground">Spend (90d)</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatPaiseINR(totals.spendPaise)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="text-xs text-muted-foreground">Leads &amp; CPL</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatNumberIN(totals.leads)} (
              {totals.cplPaise === null ? "—" : formatPaiseINR(totals.cplPaise)})
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="text-xs text-muted-foreground">Qualified &amp; Visits</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatNumberIN(totals.qualifiedLeads)} /{" "}
              {formatNumberIN(totals.visits)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="text-xs text-muted-foreground">Bookings</div>
            <div className="text-lg font-semibold text-success tabular-nums">
              {formatNumberIN(totals.bookings)}
            </div>
          </div>
        </div>
      )}

      <UtmBuilderCard
        campaigns={[campaign]}
        defaultUtmCampaign={campaign.utmKey}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-sm font-semibold">
            Creatives ({creatives.length})
          </div>
          {creatives.length === 0 ? (
            <div className="p-6 text-xs text-muted-foreground">
              No creatives added for this campaign yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {creatives.map((c) => (
                <div key={c.id} className="p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">{c.name}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">{c.format}</Badge>
                      <Badge variant="secondary">{c.language.toUpperCase()}</Badge>
                    </div>
                  </div>
                  <div className="text-muted-foreground">{c.headline}</div>
                  {c.externalId && (
                    <div className="font-mono text-[11px] text-muted-foreground">
                      External Ad ID: {c.externalId}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-sm font-semibold">
            Recent Daily Spend Ledger
          </div>
          {recentSpend.length === 0 ? (
            <div className="p-6 text-xs text-muted-foreground">
              No spend entries recorded yet. Use Import Spend CSV to add rows.
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Creative / Source</th>
                    <th className="px-3 py-2 text-right">Clicks</th>
                    <th className="px-3 py-2 text-right">Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentSpend.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {r.spendDate}
                      </td>
                      <td className="px-3 py-2">
                        <div>{r.creativeName ?? "Campaign level"}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.noteLabel ?? r.source}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(r.clicks)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatPaiseINR(r.spendPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Dialog open={creativeOpen} onOpenChange={setCreativeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Creative Variant</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => void handleAddCreative(e)} className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium">Creative Name</label>
              <Input
                required
                placeholder="e.g. Weekend Drone Cut v2"
                value={crName}
                onChange={(e) => setCrName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-medium">Format</label>
                <NativeSelect
                  value={crFormat}
                  onChange={(e) => setCrFormat(e.target.value as typeof crFormat)}
                >
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                  <option value="carousel">Carousel</option>
                  <option value="text">Text / Copy</option>
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Language</label>
                <NativeSelect
                  value={crLanguage}
                  onChange={(e) =>
                    setCrLanguage(e.target.value as typeof crLanguage)
                  }
                >
                  <option value="en">English (EN)</option>
                  <option value="kn">Kannada (KN)</option>
                  <option value="hi">Hindi (HI)</option>
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-medium">Headline</label>
              <Input
                required
                placeholder="Primary ad copy headline"
                value={crHeadline}
                onChange={(e) => setCrHeadline(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium">External Ad ID (optional)</label>
              <Input
                value={crExternalId}
                onChange={(e) => setCrExternalId(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCreativeOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createCreative.isPending}>
                {createCreative.isPending ? "Saving..." : "Add creative"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
