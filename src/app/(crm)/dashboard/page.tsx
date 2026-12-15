import { and, count, eq, sql } from "drizzle-orm";
import {
  Activity,
  Building2,
  Megaphone,
  Plug,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getDb } from "@/server/db";
import {
  adSpendDaily,
  bookings,
  campaigns,
  leads,
  plots,
  projects,
  siteVisits,
} from "@/server/db/schema";
import { getLeadOwnerFilter, getRolePermissions } from "@/server/authz/permissions";
import { getCurrentCrmUser } from "@/server/authz/server";
import { getEnv } from "@/server/env";
import { formatIndianCompact, formatNumberIN } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { RoleVerificationPanel } from "@/components/dashboard/role-verification-panel";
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
  const env = getEnv();
  const user = await getCurrentCrmUser();
  const perms = getRolePermissions(user.role);
  const ownerScope = getLeadOwnerFilter(user);
  const db = getDb();

  const orgCondition = user.orgId ? eq(leads.orgId, user.orgId) : undefined;
  const leadScopeWhere =
    ownerScope.mode === "owner_only" && ownerScope.ownerId
      ? and(orgCondition, eq(leads.ownerId, ownerScope.ownerId))
      : orgCondition;

  const [leadCountRow] = await db
    .select({ value: count() })
    .from(leads)
    .where(leadScopeWhere);

  const [visitCountRow] = await db
    .select({ value: count() })
    .from(siteVisits)
    .where(
      ownerScope.mode === "owner_only" && ownerScope.ownerId
        ? eq(siteVisits.assignedToId, ownerScope.ownerId)
        : undefined,
    );

  const [holdPlotsRow] = await db
    .select({ value: count() })
    .from(plots)
    .where(eq(plots.status, "hold"));

  const [bookingSumRow] = await db
    .select({
      total: sql<string>`coalesce(sum(${bookings.agreedPriceInr}), 0)`,
      cnt: count(),
    })
    .from(bookings)
    .where(
      ownerScope.mode === "owner_only" && ownerScope.ownerId
        ? eq(bookings.bookedById, ownerScope.ownerId)
        : undefined,
    );

  const [campaignCountRow] = await db
    .select({ value: count() })
    .from(campaigns);

  const [spendSumRow] = await db
    .select({
      total: sql<string>`coalesce(sum(${adSpendDaily.spendInr}), 0)`,
    })
    .from(adSpendDaily);

  const projectRows = await db
    .select({
      id: projects.id,
      name: projects.name,
      city: projects.city,
      locality: projects.locality,
      projectType: projects.projectType,
      reraStatus: projects.reraStatus,
      reraNumber: projects.reraNumber,
    })
    .from(projects);

  const totalLeads = Number(leadCountRow?.value ?? 0);
  const totalVisits = Number(visitCountRow?.value ?? 0);
  const activeHolds = Number(holdPlotsRow?.value ?? 0);
  const bookedRevenue = Number(bookingSumRow?.total ?? 0);
  const bookedCount = Number(bookingSumRow?.cnt ?? 0);
  const activeCampaigns = Number(campaignCountRow?.value ?? 0);
  const totalSpend = Number(spendSumRow?.total ?? 0);
  const blendedCpl = totalLeads > 0 ? Math.round(totalSpend / totalLeads) : 0;

  const kpiCards =
    perms.leadScope === "aggregates_only"
      ? [
          {
            label: "Active Campaigns",
            value: formatNumberIN(activeCampaigns),
            note: "Meta, WhatsApp, LinkedIn & Google",
            icon: Megaphone,
          },
          {
            label: "90-Day Ad Spend",
            value: formatIndianCompact(totalSpend),
            note: "Aggregated campaign media spend",
            icon: Activity,
          },
          {
            label: "Leads Captured (Aggregate)",
            value: formatNumberIN(totalLeads),
            note: "Individual lead PII hidden for Marketing",
            icon: Users,
          },
          {
            label: "Blended Cost / Lead",
            value: formatIndianCompact(blendedCpl),
            note: "Campaign ROI view",
            icon: ShieldCheck,
          },
        ]
      : [
          {
            label: ownerScope.mode === "owner_only" ? "My Assigned Leads" : "Total Leads",
            value: formatNumberIN(totalLeads),
            note:
              ownerScope.mode === "owner_only"
                ? "Scoped to your portfolio · phone masked"
                : "90-day seeded history across all channels",
            icon: Users,
          },
          {
            label: ownerScope.mode === "owner_only" ? "My Site Visits" : "Site Visits",
            value: formatNumberIN(totalVisits),
            note: "Scheduled, attended & follow-up slots",
            icon: Activity,
          },
          {
            label: "Active Plot Holds",
            value: formatNumberIN(activeHolds),
            note: "48h expiry tracked by scheduler",
            icon: Building2,
          },
          {
            label:
              ownerScope.mode === "owner_only"
                ? "My Booked Value"
                : "Booked Revenue",
            value: formatIndianCompact(bookedRevenue),
            note: `${formatNumberIN(bookedCount)} confirmed bookings`,
            icon: ShieldCheck,
          },
        ];

  const integrations = [
    {
      name: "WhatsApp Cloud API",
      mode: env.WHATSAPP_MODE === "live" ? "Live" : "Simulated",
      variant:
        env.WHATSAPP_MODE === "live"
          ? ("success" as const)
          : ("accent" as const),
    },
    {
      name: "Meta Conversions API",
      mode: env.META_CAPI_MODE === "live" ? "Live" : "Simulated",
      variant:
        env.META_CAPI_MODE === "live"
          ? ("success" as const)
          : ("accent" as const),
    },
    {
      name: "Meta Lead Ads",
      mode: "Simulated",
      variant: "accent" as const,
    },
    {
      name: "LinkedIn Lead Gen Forms",
      mode: "Not connected",
      variant: "secondary" as const,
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
          {env.DEMO_MODE && <Badge variant="outline">Sample data</Badge>}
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
            {projectRows.length === 0 ? (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                No projects seeded yet. Run <code className="font-mono">npm run db:seed</code> with{" "}
                <code className="font-mono">DEMO_MODE=true</code>.
              </p>
            ) : (
              projectRows.map((proj) => (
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
                <Badge variant={item.variant}>{item.mode}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <RoleVerificationPanel role={user.role} />
    </div>
  );
}
