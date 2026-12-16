"use client";

import { AlertCircle, AlertTriangle, Plug } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CapiTab } from "./capi-tab";
import { EventsLogTab } from "./events-log-tab";
import { IntegrationCard } from "./integration-card";
import { useIntegrationsStatusQuery } from "./queries";
import { SimulatorsBar } from "./simulators-bar";

export function IntegrationsWorkspace({ userRole }: { userRole: string }) {
  const statusQuery = useIntegrationsStatusQuery();

  if (statusQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-64 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (statusQuery.isError) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        <AlertCircle className="size-4" />
        <span>{statusQuery.error.message}</span>
      </div>
    );
  }

  const data = statusQuery.data!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Plug className="size-5 text-primary" />
            <h1 className="text-xl font-semibold text-foreground">
              Integrations Hub
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Direct backend webhook receivers, lead-form simulators, event replay, and Conversions API logging.
          </p>
        </div>
      </div>

      {data.isLocalhostWebhookUrl && (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-amber-400/70 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
          data-testid="localhost-webhook-warning"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <div>
            <p className="font-semibold">
              Backend Webhook URL is currently localhost ({data.backendPublicUrl})
            </p>
            <p className="mt-0.5">
              External providers (Meta, LinkedIn, WhatsApp) need a publicly reachable HTTPS backend URL in{" "}
              <code>BACKEND_PUBLIC_URL</code> to deliver webhooks directly to the backend without going through the frontend proxy.
            </p>
          </div>
        </div>
      )}

      {data.isDemoMode && userRole === "owner_admin" && (
        <SimulatorsBar campaigns={data.simulatorCampaigns} />
      )}

      <Tabs defaultValue="overview" className="w-full">
        <TabsList>
          <TabsTrigger value="overview">Connectors &amp; Webhooks</TabsTrigger>
          <TabsTrigger value="events">Webhook Events Log</TabsTrigger>
          <TabsTrigger value="capi">Conversions API (Simulated)</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.cards.map((card) => (
              <IntegrationCard key={card.key} card={card} userRole={userRole} />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="events">
          <EventsLogTab userRole={userRole} />
        </TabsContent>

        <TabsContent value="capi">
          <CapiTab userRole={userRole} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
