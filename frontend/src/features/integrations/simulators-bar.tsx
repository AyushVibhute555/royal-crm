"use client";

import { useMemo, useState } from "react";
import { FlaskConical, Play, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { IntegrationsStatusResponse } from "@/lib/api-client";
import {
  useSimulateBatchMutation,
  useSimulateLinkedinLeadMutation,
  useSimulateMetaLeadMutation,
  useSimulateWhatsappWebhookMutation,
} from "./queries";

export function SimulatorsBar({
  campaigns,
}: {
  campaigns: IntegrationsStatusResponse["simulatorCampaigns"];
}) {
  const metaCampaigns = useMemo(
    () => campaigns.filter((c) => c.channel === "meta"),
    [campaigns],
  );
  const linkedinCampaigns = useMemo(
    () => campaigns.filter((c) => c.channel === "linkedin"),
    [campaigns],
  );

  const [metaCampaignId, setMetaCampaignId] = useState<string>(
    () => metaCampaigns[0]?.id ?? "",
  );
  const selectedMetaCamp = useMemo(
    () => metaCampaigns.find((c) => c.id === metaCampaignId) ?? metaCampaigns[0],
    [metaCampaignId, metaCampaigns],
  );
  const [metaCreativeId, setMetaCreativeId] = useState<string>("");
  const [metaFormName, setMetaFormName] = useState<string>(
    "Royal Greens Brochure Lead Form",
  );
  const [linkedinCampaignId, setLinkedinCampaignId] = useState<string>(
    () => linkedinCampaigns[0]?.id ?? "",
  );
  const [batchCount, setBatchCount] = useState<number>(5);
  const [waScenario, setWaScenario] = useState<"bsuid_inbound" | "phone_inbound">(
    "bsuid_inbound",
  );

  const simMeta = useSimulateMetaLeadMutation();
  const simLinkedin = useSimulateLinkedinLeadMutation();
  const simBatch = useSimulateBatchMutation();
  const simWhatsapp = useSimulateWhatsappWebhookMutation();

  const handleSimulateWhatsapp = async () => {
    try {
      const res = await simWhatsapp.mutateAsync({ scenario: waScenario });
      toast.success(
        `${res.label}: WhatsApp Cloud webhook processed (${res.events[0]?.eventKey ?? "ok"})`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "WhatsApp simulation failed",
      );
    }
  };

  const handleSimulateMeta = async () => {
    try {
      const chosenCreativeId =
        metaCreativeId || selectedMetaCamp?.creatives[0]?.id || undefined;
      const res = await simMeta.mutateAsync({
        ...(selectedMetaCamp?.id ? { campaignId: selectedMetaCamp.id } : {}),
        ...(chosenCreativeId ? { creativeId: chosenCreativeId } : {}),
        ...(metaFormName.trim() ? { formName: metaFormName.trim() } : {}),
      });
      toast.success(
        `${res.label}: Meta lead injected via signed webhook (${res.events[0]?.eventKey ?? "ok"})`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Meta lead simulation failed",
      );
    }
  };

  const handleSimulateLinkedin = async () => {
    try {
      const chosenCampaign =
        linkedinCampaignId || linkedinCampaigns[0]?.id || undefined;
      const res = await simLinkedin.mutateAsync({
        ...(chosenCampaign ? { campaignId: chosenCampaign } : {}),
        formName: "NRI Villa Plot Interest Form",
      });
      toast.success(
        `${res.label}: LinkedIn lead injected via signed webhook (${res.events[0]?.eventKey ?? "ok"})`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "LinkedIn simulation failed",
      );
    }
  };

  const handleSimulateBatch = async () => {
    const safeCount = Math.min(25, Math.max(1, Math.trunc(batchCount || 5)));
    try {
      const res = await simBatch.mutateAsync(safeCount);
      toast.success(
        `${res.label}: dispatched ${res.createdCount} signed webhook lead events`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Batch simulation failed",
      );
    }
  };

  return (
    <Card
      className="border-amber-300/80 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20"
      data-testid="demo-simulators-bar"
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="size-4 text-amber-700 dark:text-amber-300" />
            <CardTitle className="text-sm font-semibold">
              Webhook Lead Simulators
            </CardTitle>
            <Badge
              variant="secondary"
              className="border border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-900 dark:text-amber-100"
            >
              Simulated
            </Badge>
          </div>
          <span className="text-xs text-muted-foreground">
            Owner + DEMO_MODE only — sends real HMAC-signed payloads through the backend webhook routes
          </span>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Meta Lead Ad Simulator */}
        <div className="space-y-2.5 rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Meta Lead Ad</span>
            <Badge variant="outline" className="text-[10px]">
              Simulated
            </Badge>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-meta-campaign" className="text-[11px]">
              Campaign
            </Label>
            <select
              id="sim-meta-campaign"
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={selectedMetaCamp?.id ?? ""}
              onChange={(e) => {
                setMetaCampaignId(e.target.value);
                setMetaCreativeId("");
              }}
            >
              {metaCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-meta-form" className="text-[11px]">
              Form Name
            </Label>
            <Input
              id="sim-meta-form"
              className="h-8 text-xs"
              value={metaFormName}
              onChange={(e) => setMetaFormName(e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={simMeta.isPending}
            onClick={handleSimulateMeta}
          >
            <Play className="mr-1.5 size-3.5" />
            {simMeta.isPending
              ? "Simulating Meta..."
              : "Simulate Meta lead (Simulated)"}
          </Button>
        </div>

        {/* LinkedIn Simulator */}
        <div className="space-y-2.5 rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">LinkedIn Lead Gen</span>
            <Badge variant="outline" className="text-[10px]">
              Simulated
            </Badge>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-li-campaign" className="text-[11px]">
              Campaign
            </Label>
            <select
              id="sim-li-campaign"
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={linkedinCampaignId || (linkedinCampaigns[0]?.id ?? "")}
              onChange={(e) => setLinkedinCampaignId(e.target.value)}
            >
              {linkedinCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Dispatches signed payload using{" "}
            <code>X-Royal-Simulated-Signature</code> and tags the lead{" "}
            <code>is_demo_seed=true</code>.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="w-full"
            disabled={simLinkedin.isPending}
            onClick={handleSimulateLinkedin}
          >
            <Play className="mr-1.5 size-3.5" />
            {simLinkedin.isPending
              ? "Simulating LinkedIn..."
              : "Simulate LinkedIn lead (Simulated)"}
          </Button>
        </div>

        {/* Batch Simulator */}
        <div className="space-y-2.5 rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Mixed Batch Run</span>
            <Badge variant="outline" className="text-[10px]">
              Simulated (Max 25)
            </Badge>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-batch-count" className="text-[11px]">
              Number of leads (1–25)
            </Label>
            <Input
              id="sim-batch-count"
              type="number"
              min={1}
              max={25}
              className="h-8 text-xs"
              value={batchCount}
              onChange={(e) => setBatchCount(Number(e.target.value))}
            />
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Alternates Meta and LinkedIn signed webhooks with fake Indian test phone patterns.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full"
            disabled={simBatch.isPending}
            onClick={handleSimulateBatch}
          >
            <Sparkles className="mr-1.5 size-3.5" />
            {simBatch.isPending
              ? "Running Batch..."
              : "Simulate batch (Simulated)"}
          </Button>
        </div>

        {/* WhatsApp Cloud Webhook Simulator */}
        <div className="space-y-2.5 rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">WhatsApp Cloud Webhook</span>
            <Badge variant="outline" className="text-[10px]">
              Simulated
            </Badge>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-wa-scenario" className="text-[11px]">
              Inbound scenario
            </Label>
            <select
              id="sim-wa-scenario"
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              value={waScenario}
              onChange={(e) =>
                setWaScenario(e.target.value as "bsuid_inbound" | "phone_inbound")
              }
            >
              <option value="bsuid_inbound">Phoneless BSUID Inbound</option>
              <option value="phone_inbound">Phone-shared Inbound</option>
            </select>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Sends an <code>X-Hub-Signature-256</code> signed webhook directly to{" "}
            <code>/api/webhooks/whatsapp</code>.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="w-full"
            disabled={simWhatsapp.isPending}
            onClick={handleSimulateWhatsapp}
            data-testid="simulate-whatsapp-webhook-btn"
          >
            <Play className="mr-1.5 size-3.5" />
            {simWhatsapp.isPending
              ? "Simulating WhatsApp..."
              : "Simulate WhatsApp webhook (Simulated)"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
