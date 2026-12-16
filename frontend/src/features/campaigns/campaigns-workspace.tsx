"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Plus,
  Sparkles,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjectsListQuery } from "@/features/inventory/queries";
import { formatIndianCompact, formatNumberIN, formatPaiseINR } from "@/lib/format";
import { AdSpendImportDialog } from "./ad-spend-import-dialog";
import { CreateCampaignDialog } from "./create-campaign-dialog";
import {
  useCampaignPerformanceQuery,
  useCampaignsListQuery,
  useSyncMockAdSpendMutation,
} from "./queries";
import { UtmBuilderCard } from "./utm-builder-card";

function formatCostOrDash(paise: number | null): string {
  return paise === null ? "—" : formatPaiseINR(paise);
}

export function CampaignsWorkspace({ userRole }: { userRole: string }) {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const listQuery = useCampaignsListQuery();
  const perfQuery = useCampaignPerformanceQuery({
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  });
  const projectsQuery = useProjectsListQuery();
  const syncMockMutation = useSyncMockAdSpendMutation();

  const campaigns = listQuery.data?.items ?? [];
  const isDemoMode = listQuery.data?.isDemoMode ?? false;
  const projects = projectsQuery.data?.items ?? [];
  const totals = perfQuery.data?.totals;

  const byCampaignList = perfQuery.data?.byCampaign;
  const byCampaignMap = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof byCampaignList>[number]
    >();
    for (const row of byCampaignList ?? []) {
      map.set(row.campaignId, row);
    }
    return map;
  }, [byCampaignList]);

  const handleSyncMock = async () => {
    try {
      const res = await syncMockMutation.mutateAsync();
      toast.success(
        `${res.label}: synced ${res.upserted} daily spend rows for ${res.spendDate}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            Campaigns &amp; Attribution
          </h1>
          <p className="text-sm text-muted-foreground">
            Channel spend, cost-per-lead, qualified conversion funnel, creative ROI,
            and UTM link generation ({userRole.replace("_", " ")} view).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode && (
            <Button
              type="button"
              variant="outline"
              disabled={syncMockMutation.isPending}
              onClick={() => void handleSyncMock()}
            >
              <Sparkles className="h-4 w-4" />
              {syncMockMutation.isPending
                ? "Syncing..."
                : "Sync mock spend (Simulated)"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setImportOpen(true)}
          >
            <Upload className="h-4 w-4" />
            Import Spend CSV
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Campaign
          </Button>
        </div>
      </div>

      {/* Date range filter */}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3 text-xs">
        <div className="space-y-1">
          <label className="font-medium text-muted-foreground">From date</label>
          <Input
            type="date"
            aria-label="Performance from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 w-40"
          />
        </div>
        <div className="space-y-1">
          <label className="font-medium text-muted-foreground">To date</label>
          <Input
            type="date"
            aria-label="Performance to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 w-40"
          />
        </div>
        {(dateFrom || dateTo) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
            }}
          >
            Reset range (Last 90d)
          </Button>
        )}
        {perfQuery.data && (
          <span className="ml-auto text-[11px] text-muted-foreground">
            Window: {perfQuery.data.dateFrom} to {perfQuery.data.dateTo}
          </span>
        )}
      </div>

      {/* KPI Strip */}
      {perfQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : perfQuery.isError ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          {perfQuery.error.message}
        </div>
      ) : totals ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Total Ad Spend</div>
            <div className="mt-1 text-xl font-semibold text-foreground tabular-nums">
              {formatPaiseINR(totals.spendPaise)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {formatNumberIN(totals.impressions)} impr •{" "}
              {formatNumberIN(totals.clicks)} clicks
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Leads &amp; CPL</div>
            <div className="mt-1 text-xl font-semibold text-foreground tabular-nums">
              {formatNumberIN(totals.leads)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Cost/Lead: {formatCostOrDash(totals.cplPaise)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">
              Qualified &amp; Visits
            </div>
            <div className="mt-1 text-xl font-semibold text-foreground tabular-nums">
              {formatNumberIN(totals.qualifiedLeads)} qual •{" "}
              {formatNumberIN(totals.visits)} visits
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              CPQL: {formatCostOrDash(totals.cpqPaise)} • CPV:{" "}
              {formatCostOrDash(totals.cpvPaise)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">
              Bookings &amp; Cost/Booking
            </div>
            <div className="mt-1 text-xl font-semibold text-success tabular-nums">
              {formatNumberIN(totals.bookings)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              CPB: {formatCostOrDash(totals.cpbPaise)}
            </div>
          </div>
        </div>
      ) : null}

      {/* UTM Builder */}
      <UtmBuilderCard campaigns={campaigns} />

      {/* Campaigns Performance Table */}
      <div className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-foreground">
              Campaign ROI Breakdown ({formatNumberIN(campaigns.length)})
            </h2>
          </div>
        </div>

        {listQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No campaigns configured yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Campaign</th>
                  <th className="px-4 py-2.5 font-medium">UTM Key</th>
                  <th className="px-4 py-2.5 font-medium">Channel</th>
                  <th className="px-4 py-2.5 font-medium text-right">Budget</th>
                  <th className="px-4 py-2.5 font-medium text-right">Spend</th>
                  <th className="px-4 py-2.5 font-medium text-right">Leads</th>
                  <th className="px-4 py-2.5 font-medium text-right">CPL</th>
                  <th className="px-4 py-2.5 font-medium text-right">Qualified</th>
                  <th className="px-4 py-2.5 font-medium text-right">Visits</th>
                  <th className="px-4 py-2.5 font-medium text-right">Bookings</th>
                  <th className="px-4 py-2.5 font-medium text-right">CPB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {campaigns.map((camp) => {
                  const m = byCampaignMap.get(camp.id);
                  return (
                    <tr key={camp.id} className="hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        <Link
                          href={`/campaigns/${camp.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {camp.name}
                        </Link>
                        {camp.projectName && (
                          <div className="text-[11px] text-muted-foreground">
                            {camp.projectName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {camp.utmKey}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline">{camp.channel}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatIndianCompact(camp.budgetInr)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatPaiseINR(m?.spendPaise ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatNumberIN(m?.leads ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatCostOrDash(m?.cplPaise ?? null)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatNumberIN(m?.qualifiedLeads ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatNumberIN(m?.visits ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                        {formatNumberIN(m?.bookings ?? 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatCostOrDash(m?.cpbPaise ?? null)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Creative + Locality tables */}
      {perfQuery.data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Creative Performance
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Creative</th>
                    <th className="px-3 py-2 font-medium text-right">Spend</th>
                    <th className="px-3 py-2 font-medium text-right">Leads</th>
                    <th className="px-3 py-2 font-medium text-right">CPL</th>
                    <th className="px-3 py-2 font-medium text-right">Booked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {perfQuery.data.byCreative.map((cr) => (
                    <tr key={cr.creativeId} className="hover:bg-muted/30">
                      <td className="px-3 py-2">
                        <div className="font-medium text-foreground">
                          {cr.creativeName}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {cr.campaignName}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatPaiseINR(cr.spendPaise)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(cr.leads)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatCostOrDash(cr.cplPaise)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(cr.bookings)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Top Localities by Funnel Depth
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Locality</th>
                    <th className="px-3 py-2 font-medium text-right">Leads</th>
                    <th className="px-3 py-2 font-medium text-right">Qualified</th>
                    <th className="px-3 py-2 font-medium text-right">Visits</th>
                    <th className="px-3 py-2 font-medium text-right">Booked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {perfQuery.data.byLocality.map((loc) => (
                    <tr key={loc.locality} className="hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium text-foreground">
                        {loc.locality}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(loc.leads)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(loc.qualifiedLeads)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatNumberIN(loc.visits)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatNumberIN(loc.bookings)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <CreateCampaignDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        projects={projects}
      />
      <AdSpendImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}
