import { redirect } from "next/navigation";
import {
  Activity,
  Building2,
  Megaphone,
  Plug,
  ShieldCheck,
  Users,
} from "lucide-react";
import { fetchDashboardOverview } from "@/lib/server-api";
import { formatIndianCompact, formatNumberIN } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { RoleVerificationPanel } from "@/features/dashboard/components/role-verification-panel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = {
  title: "Dashboard",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ startDate?: string; endDate?: string }>;
}) {
  const params = await searchParams;
  const overview = await fetchDashboardOverview(params);
  if (!overview) {
    redirect("/login");
  }

  const { metrics, projects, integrations, role, demoMode, scope } = overview;

  const kpiCards =
    scope === "aggregates_only"
      ? [
          {
            label: "Active Campaigns",
            value: formatNumberIN(metrics.activeCampaigns),
            note: "Meta, WhatsApp, LinkedIn & Google",
            icon: Megaphone,
          },
          {
            label: "90-Day Ad Spend",
            value: formatIndianCompact(metrics.totalAdSpendInr),
            note: "Aggregated campaign media spend",
            icon: Activity,
          },
          {
            label: "Leads Captured (Aggregate)",
            value: formatNumberIN(metrics.totalLeads),
            note: "Individual lead PII hidden for Marketing",
            icon: Users,
          },
          {
            label: "Blended Cost / Lead",
            value: formatIndianCompact(metrics.blendedCplInr),
            note: "Campaign ROI view",
            icon: ShieldCheck,
          },
        ]
      : [
          {
            label: scope === "own_and_assigned" ? "My Assigned Leads" : "Total Leads",
            value: formatNumberIN(metrics.totalLeads),
            note:
              scope === "own_and_assigned"
                ? "Scoped to your portfolio · phone masked"
                : "90-day seeded history across all channels",
            icon: Users,
          },
          {
            label: scope === "own_and_assigned" ? "My Site Visits" : "Site Visits",
            value: formatNumberIN(metrics.totalVisits),
            note: "Scheduled, attended & follow-up slots",
            icon: Activity,
          },
          {
            label: "Active Plot Holds",
            value: formatNumberIN(metrics.activeHolds),
            note: "48h expiry tracked by scheduler",
            icon: Building2,
          },
          {
            label:
              scope === "own_and_assigned"
                ? "My Booked Value"
                : "Booked Revenue",
            value: formatIndianCompact(metrics.bookedRevenueInr),
            note: `${formatNumberIN(metrics.bookedCount)} confirmed bookings`,
            icon: ShieldCheck,
          },
        ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Executive Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Royal Infra Realty lead operations, plot inventory, and attribution health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">Dashboard · M8</Badge>
          {demoMode && <Badge variant="outline">Sample data</Badge>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="text-xs font-medium uppercase tracking-wider">
                  {card.label}
                </CardDescription>
                <Icon className="h-4 w-4 text-accent" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight tabular-nums">
                  {card.value}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{card.note}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          ["Contacted", overview.kpis.contactedPct, "%"],
          ["Avg. first response", overview.kpis.avgFirstResponseMinutes, " min"],
          ["Visits scheduled", overview.kpis.visitsScheduled, ""],
          ["Visits completed", overview.kpis.visitsCompleted, ""],
        ].map(([label, value, suffix]) => (
          <Card key={String(label)}>
            <CardHeader className="pb-2">
              <CardDescription>{String(label)}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-xl font-semibold tabular-nums">
                {value === null ? "—" : `${String(value)}${suffix}`}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Leads by day</CardTitle>
            <CardDescription>{overview.period.start} to {overview.period.end}</CardDescription>
          </CardHeader>
          <CardContent>
            {overview.leadsOverTime.length === 0 ? (
              <p className="text-sm text-muted-foreground">No leads in this period.</p>
            ) : (
              <div className="flex h-44 items-end gap-2 border-b border-border pb-1">
                {overview.leadsOverTime.map((row) => {
                  const total = row.meta + row.linkedin + row.landing_page + row.referral + row.offline + row.other;
                  const max = Math.max(...overview.leadsOverTime.map((item) => item.meta + item.linkedin + item.landing_page + item.referral + item.offline + item.other), 1);
                  return (
                    <div key={row.date} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${row.date}: ${total} leads`}>
                      <div className="w-full rounded-t-sm bg-accent" style={{ height: `${Math.max(8, (total / max) * 150)}px` }} />
                      <span className="hidden text-[9px] text-muted-foreground sm:block">{row.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales funnel</CardTitle>
            <CardDescription>Stage counts and step conversion</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {overview.funnel.map((row) => (
              <div key={row.stage} className="grid grid-cols-[130px_1fr_45px] items-center gap-2 text-xs">
                <span className="capitalize text-muted-foreground">{row.stage}</span>
                <div className="h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, Math.min(100, row.conversionPct ?? 0))}%` }} />
                </div>
                <span className="text-right font-medium tabular-nums">{row.count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Source split</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {overview.sourceSplit.map((row) => (
              <div key={row.source} className="flex items-center justify-between text-sm">
                <span className="capitalize text-muted-foreground">{row.source.replaceAll("_", " ")}</span>
                <span className="font-medium tabular-nums">{row.count}</span>
              </div>
            ))}
            {overview.sourceSplit.length === 0 && <p className="text-sm text-muted-foreground">No source data.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>First response time</CardTitle>
          </CardHeader>
          <CardContent className="flex h-40 items-end gap-3">
            {overview.responseHistogram.map((row) => {
              const max = Math.max(...overview.responseHistogram.map((item) => item.count), 1);
              return (
                <div key={row.bucket} className="flex flex-1 flex-col items-center justify-end gap-1 text-[10px] text-muted-foreground">
                  <span className="tabular-nums">{row.count}</span>
                  <div className="w-full rounded-t bg-secondary-foreground/30" style={{ height: `${Math.max(6, (row.count / max) * 120)}px` }} />
                  <span>{row.bucket}</span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Locality demand</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {overview.localityDemand.slice(0, 8).map((row) => {
              const max = Math.max(...overview.localityDemand.map((item) => item.count), 1);
              return (
                <div key={row.locality} className="space-y-1">
                  <div className="flex justify-between text-xs"><span>{row.locality}</span><span className="tabular-nums">{row.count}</span></div>
                  <div className="h-2 rounded-full bg-secondary"><div className="h-full rounded-full bg-accent" style={{ width: `${(row.count / max) * 100}%` }} /></div>
                </div>
              );
            })}
            {overview.localityDemand.length === 0 && <p className="text-sm text-muted-foreground">No locality data.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Top campaigns</CardTitle><CardDescription>Spend and resulting demand</CardDescription></CardHeader>
          <CardContent>
            {overview.topCampaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground">No campaign performance data.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="py-2 text-left">Campaign</th><th className="text-right">Spend</th><th className="text-right">Leads</th><th className="text-right">Visits</th></tr></thead>
                  <tbody>{overview.topCampaigns.map((row) => (
                    <tr key={row.id} className="border-t border-border"><td className="py-2 pr-2">{row.name}</td><td className="text-right tabular-nums">{formatIndianCompact(row.spendInr)}</td><td className="text-right tabular-nums">{row.leads}</td><td className="text-right tabular-nums">{row.visits}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Live alerts</CardTitle><CardDescription>Operational exceptions needing attention</CardDescription></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            {[
              ["Untouched SLA", overview.alerts.untouchedSla],
              ["Overdue tasks", overview.alerts.overdueTasks],
              ["Today's visits", overview.alerts.todaysVisits],
              ["Expiring holds", overview.alerts.expiringHolds],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{String(value)}</p></div>
            ))}
          </CardContent>
        </Card>
      </div>

      {overview.agentLeaderboard.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Agent leaderboard</CardTitle><CardDescription>Scoped to visible assigned portfolio</CardDescription></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground"><tr><th className="py-2 text-left">Advisor</th><th className="text-right">Leads</th><th className="text-right">Contacted</th><th className="text-right">Visits</th><th className="text-right">Bookings</th></tr></thead>
              <tbody>{overview.agentLeaderboard.map((row) => (
                <tr key={row.agentId} className="border-t border-border"><td className="py-2 pr-2">{row.name}</td><td className="text-right tabular-nums">{row.leads}</td><td className="text-right tabular-nums">{row.contactedPct}%</td><td className="text-right tabular-nums">{row.visitsAttended}</td><td className="text-right tabular-nums">{row.bookings}</td></tr>
              ))}</tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Active Portfolio &amp; RERA Status</CardTitle>
                <CardDescription className="mt-1">
                  Sample Royal Infra Realty projects seeded for the demo.
                </CardDescription>
              </div>
              <Building2 className="h-5 w-5 text-accent" />
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 text-sm">
            {projects.length === 0 ? (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                No projects seeded yet. Run <code className="font-mono">npm run db:seed</code> with{" "}
                <code className="font-mono">DEMO_MODE=true</code>.
              </p>
            ) : (
              projects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-lg border border-border bg-secondary/40 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-foreground">{proj.name}</p>
                    <Badge
                      variant={
                        proj.reraStatus === "registered" ? "success" : "secondary"
                      }
                    >
                      {proj.reraStatus === "registered"
                        ? "RERA Registered"
                        : "Non-RERA"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {proj.locality}, {proj.city} ·{" "}
                    {proj.projectType === "farm_land"
                      ? "Managed Farm Parcels"
                      : "Plotted Layout"}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {proj.reraNumber ?? "Not applicable (as declared by company)"}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Integration Modes</CardTitle>
                <CardDescription className="mt-1">
                  Live runtime configuration status
                </CardDescription>
              </div>
              <Plug className="h-5 w-5 text-accent" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {integrations.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
              >
                <span className="font-medium text-foreground">{item.name}</span>
                <Badge
                  variant={
                    item.mode === "Live"
                      ? "success"
                      : item.mode === "Simulated"
                        ? "accent"
                        : "secondary"
                  }
                >
                  {item.mode}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {overview.activity.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Live activity</CardTitle><CardDescription>Recent role-scoped CRM events</CardDescription></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {overview.activity.slice(0, 8).map((item) => (
                <div key={item.id} className="border-l-2 border-accent pl-3">
                  <p className="text-sm text-foreground">{item.summary}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString("en-IN")}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <RoleVerificationPanel role={role} />
    </div>
  );
}
