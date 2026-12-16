"use client";

import { Clock, FlaskConical, Play } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRunManualTickMutation } from "./queries";
import { useRuntimeConfigQuery } from "@/features/notifications/queries";

export function DemoSchedulerPanel() {
  const cfgQuery = useRuntimeConfigQuery();
  const tickMut = useRunManualTickMutation();

  const handleRunTick = async () => {
    try {
      const res = await tickMut.mutateAsync();
      toast.success(
        `Tick ran (${res.source}): ${res.slaBreachesAlerted} SLA alert(s), ${res.holdsReleased} hold(s) released, ${res.dueJobsProcessed} due job(s)`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tick failed");
    }
  };

  return (
    <Card className="border-amber-300/80 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4 text-amber-700 dark:text-amber-300" />
            Scheduler &amp; Time Scale Control
          </CardTitle>
          <Badge
            variant="secondary"
            className="border border-amber-400 bg-amber-100 text-amber-950"
          >
            DEMO_TIME_SCALE: {cfgQuery.data?.demoTimeScale ?? 1}x
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <p className="max-w-2xl text-muted-foreground">
          In <code>DEMO_MODE</code>, background polling triggers the scheduler at most once every 10–12 seconds, and delays/SLAs scale by{" "}
          <code>DEMO_TIME_SCALE</code> (configured in <code>backend/.env</code>). Trigger an immediate sweep anytime below.
        </p>
        <Button
          type="button"
          size="sm"
          disabled={tickMut.isPending}
          onClick={() => void handleRunTick()}
          data-testid="demo-control-run-tick-btn"
        >
          {tickMut.isPending ? (
            <FlaskConical className="mr-1.5 size-3.5" />
          ) : (
            <Play className="mr-1.5 size-3.5" />
          )}
          {tickMut.isPending ? "Running..." : "Run tick now"}
        </Button>
      </CardContent>
    </Card>
  );
}
