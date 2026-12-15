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

export default async function DashboardPage() {
  const overview = await fetchDashboardOverview();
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
          <Badge variant="accent">Core Shell · M1</Badge>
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

      <RoleVerificationPanel role={role} />
    </div>
  );
}
