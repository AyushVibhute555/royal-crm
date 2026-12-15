import {
  Activity,
  Building2,
  Database,
  Plug,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getEnv } from "@/server/env";
import { formatINR, formatNumberIN } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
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

export default function DashboardPage() {
  const env = getEnv();

  const kpiCards = [
    {
      label: "Total Leads",
      value: formatNumberIN(0),
      note: "Demo seed populates in M1",
      icon: Users,
    },
    {
      label: "Site Visits Scheduled",
      value: formatNumberIN(0),
      note: "Visit calendar arrives in M7",
      icon: Activity,
    },
    {
      label: "Active Plot Holds",
      value: formatNumberIN(0),
      note: "Inventory board arrives in M3",
      icon: Building2,
    },
    {
      label: "Booked Revenue",
      value: formatINR(0),
      note: "Indian rupee formatting active",
      icon: ShieldCheck,
    },
  ];

  const integrations = [
    {
      name: "WhatsApp Cloud API",
      mode: env.WHATSAPP_MODE === "live" ? "Live" : "Simulated",
      variant: env.WHATSAPP_MODE === "live" ? ("success" as const) : ("accent" as const),
    },
    {
      name: "Meta Conversions API",
      mode: env.META_CAPI_MODE === "live" ? "Live" : "Simulated",
      variant: env.META_CAPI_MODE === "live" ? ("success" as const) : ("accent" as const),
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
          <Badge variant="accent">Foundation · M0</Badge>
          {env.DEMO_MODE && <Badge variant="outline">Demo mode</Badge>}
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
                <CardTitle>Platform Foundation Status</CardTitle>
                <CardDescription className="mt-1">
                  Core infrastructure verified in Milestone M0 before data seeding.
                </CardDescription>
              </div>
              <Database className="h-5 w-5 text-accent" />
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 text-sm">
            <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
              <p className="font-medium text-foreground">PostgreSQL + Drizzle ORM</p>
              <p className="mt-1 text-xs text-muted-foreground">
                38 portable multi-tenant tables with <code className="font-mono">pg_trgm</code> fuzzy search indexes.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
              <p className="font-medium text-foreground">Better Auth Security</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Cookie sessions, disabled public sign-up, and rate-limited login routes.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
              <p className="font-medium text-foreground">Next.js 16 Proxy Guard</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Protected CRM route group with server-side session verification.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
              <p className="font-medium text-foreground">Design System &amp; Themes</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Warm charcoal (#292722) &amp; gold tokens with light/dark theme switching.
              </p>
            </div>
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
    </div>
  );
}
