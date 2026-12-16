"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { IntegrationCardItem } from "@/lib/api-client";
import { formatDateTimeIN, formatNumberIN } from "@/lib/format";
import {
  useRevealVerifyTokenMutation,
  useTestConnectionMutation,
} from "./queries";

function modeBadge(mode: IntegrationCardItem["mode"]) {
  if (mode === "live") {
    return (
      <Badge variant="default" className="bg-emerald-600 text-white">
        Live
      </Badge>
    );
  }
  if (mode === "simulated") {
    return (
      <Badge
        variant="secondary"
        className="border border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
      >
        Simulated
      </Badge>
    );
  }
  return <Badge variant="outline">Not connected</Badge>;
}

export function IntegrationCard({
  card,
  userRole,
}: {
  card: IntegrationCardItem;
  userRole: string;
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);

  const revealMutation = useRevealVerifyTokenMutation();
  const testMutation = useTestConnectionMutation();

  const canRunTest =
    card.canTestConnection &&
    (card.key === "meta_leads" ||
      card.key === "linkedin_leads" ||
      card.key === "whatsapp_cloud");

  const handleCopyWebhook = async () => {
    if (!card.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(card.webhookUrl);
      setCopiedUrl(true);
      toast.success("Webhook URL copied");
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      toast.error("Unable to copy URL");
    }
  };

  const handleRevealToggle = async () => {
    if (revealedToken !== null) {
      setRevealedToken(null);
      return;
    }
    try {
      const providerKey =
        card.key === "whatsapp_cloud" ? "whatsapp_cloud" : "meta_leads";
      const res = await revealMutation.mutateAsync(providerKey);
      setRevealedToken(res.token);
      toast.success("Verify token revealed (audit logged)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reveal token");
    }
  };

  const handleTestConnection = async () => {
    if (
      card.key !== "meta_leads" &&
      card.key !== "linkedin_leads" &&
      card.key !== "whatsapp_cloud"
    ) {
      return;
    }
    try {
      const res = await testMutation.mutateAsync(card.key);
      toast.success(
        `${res.label}: dispatched signed test event (${res.events[0]?.eventKey ?? "ok"})`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Test connection failed",
      );
    }
  };

  return (
    <Card className="flex flex-col justify-between" data-testid={`integration-card-${card.key}`}>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="text-base font-semibold">
            {card.displayName}
          </CardTitle>
          <div className="flex items-center gap-1.5">
            {card.arrivesInMilestone && (
              <Badge variant="outline" className="text-xs">
                {card.arrivesInMilestone}
              </Badge>
            )}
            {modeBadge(card.mode)}
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {card.description}
        </p>
        {card.note && (
          <p className="rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-foreground/85">
            {card.note}
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {card.webhookUrl && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <span className="flex items-center gap-1">
                <Link2 className="size-3" />
                Direct Backend Webhook URL
              </span>
              {card.signatureHeader && (
                <code className="rounded bg-muted px-1 py-0.5 text-[10px]">
                  {card.signatureHeader}
                </code>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <code className="min-w-0 flex-1 truncate rounded border border-border bg-muted/50 px-2 py-1 text-[11px] text-foreground">
                {card.webhookUrl}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 shrink-0 px-2"
                onClick={handleCopyWebhook}
                aria-label={`Copy webhook URL for ${card.displayName}`}
              >
                {copiedUrl ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </Button>
            </div>
          </div>
        )}

        {(card.verifyTokenMasked !== null ||
          (card.canRevealVerifyToken && userRole === "owner_admin")) && (
          <div className="space-y-1">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Verify Token
            </div>
            <div className="flex items-center justify-between gap-2 rounded border border-border bg-muted/30 px-2.5 py-1.5">
              <code
                className="truncate text-[11px] font-mono"
                data-testid={`verify-token-${card.key}`}
              >
                {revealedToken !== null
                  ? revealedToken || "Not configured"
                  : (card.verifyTokenMasked ?? "Not configured")}
              </code>
              {card.canRevealVerifyToken &&
                userRole === "owner_admin" &&
                card.verifyTokenMasked !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  disabled={revealMutation.isPending}
                  onClick={handleRevealToggle}
                >
                  {revealedToken !== null ? (
                    <>
                      <EyeOff className="mr-1 size-3" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="mr-1 size-3" />
                      Reveal
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Setup Checklist
          </div>
          <ul className="space-y-1">
            {card.checklist.map((step) => (
              <li
                key={step}
                className="flex items-start gap-1.5 text-muted-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary/70" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/20 p-2.5">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
              7-Day Events
            </div>
            <div className="mt-0.5 font-semibold text-foreground">
              {formatNumberIN(card.counts7d.total)} total
              {card.counts7d.failed > 0 && (
                <span className="ml-1.5 text-destructive">
                  ({card.counts7d.failed} failed)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
              Last Event
            </div>
            <div className="mt-0.5 truncate font-medium text-foreground">
              {card.lastEventAt ? formatDateTimeIN(card.lastEventAt) : "None yet"}
            </div>
          </div>
        </div>

        {canRunTest && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={testMutation.isPending}
            onClick={handleTestConnection}
          >
            <FlaskConical className="mr-1.5 size-3.5" />
            {testMutation.isPending
              ? "Dispatching Signed Test..."
              : "Test connection (Simulated)"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
