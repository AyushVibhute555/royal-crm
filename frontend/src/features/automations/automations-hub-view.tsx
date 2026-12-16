"use client";

import { useState } from "react";
import {
  AlertCircle,
  Clock,
  Edit3,
  FlaskConical,
  Play,
  Plus,
  Trash2,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AutomationRuleItem } from "@/lib/api-client";
import { formatDateTimeIN, formatNumberIN } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DryRunDialog } from "./dry-run-dialog";
import {
  useAutomationRulesQuery,
  useDeleteAutomationRuleMutation,
  useRunManualTickMutation,
  useSlaSettingsQuery,
  useUpdateAutomationRuleMutation,
  useUpdateSlaSettingsMutation,
} from "./queries";
import { RuleBuilderDialog } from "./rule-builder-dialog";
import { RunsLogTab, ScheduledJobsTab } from "./runs-log-tab";

export function AutomationsHubView() {
  const rulesQuery = useAutomationRulesQuery();
  const slaQuery = useSlaSettingsQuery();

  const toggleMutation = useUpdateAutomationRuleMutation();
  const deleteMutation = useDeleteAutomationRuleMutation();
  const slaMutation = useUpdateSlaSettingsMutation();
  const tickMutation = useRunManualTickMutation();

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRuleItem | null>(null);
  const [dryRunRule, setDryRunRule] = useState<AutomationRuleItem | null>(null);
  const [slaInput, setSlaInput] = useState<string>("");

  const handleToggleRule = async (rule: AutomationRuleItem) => {
    try {
      await toggleMutation.mutateAsync({
        id: rule.id,
        body: { isEnabled: !rule.isEnabled },
      });
      toast.success(
        `${rule.name} ${!rule.isEnabled ? "enabled" : "paused"}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Toggle failed");
    }
  };

  const handleDeleteRule = async (rule: AutomationRuleItem) => {
    try {
      await deleteMutation.mutateAsync(rule.id);
      toast.success(`Deleted "${rule.name}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleRunTickNow = async () => {
    try {
      const res = await tickMutation.mutateAsync();
      toast.success(
        `Scheduler tick ran: ${res.slaBreachesAlerted} SLA alert(s), ${res.holdsReleased} hold(s) released, ${res.dueJobsProcessed} job(s)`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tick failed");
    }
  };

  const handleSaveSla = async () => {
    const current = slaQuery.data;
    if (!current) return;
    const mins = Number(slaInput || current.slaMinutes);
    if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
      toast.error("SLA threshold must be between 1 and 1440 minutes");
      return;
    }
    try {
      await slaMutation.mutateAsync({
        slaMinutes: mins,
        workingHours: current.workingHours,
      });
      toast.success(`Untouched lead SLA updated to ${mins} minutes`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  if (rulesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (rulesQuery.isError) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-destructive">
          <AlertCircle className="size-4" />
          <span>{rulesQuery.error.message}</span>
        </CardContent>
      </Card>
    );
  }

  const rules = rulesQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-foreground">
            <Workflow className="size-6 text-primary" />
            Automations &amp; Scheduler
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deterministic JSON workflow rules, IST working-hours gates, SLA breach monitoring, and scheduled jobs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={tickMutation.isPending}
            onClick={() => void handleRunTickNow()}
            data-testid="run-scheduler-tick-btn"
          >
            <Play className="mr-1.5 size-3.5" />
            {tickMutation.isPending ? "Running Tick..." : "Run scheduler tick now"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditingRule(null);
              setBuilderOpen(true);
            }}
            data-testid="new-automation-rule-btn"
          >
            <Plus className="mr-1.5 size-3.5" />
            New Rule
          </Button>
        </div>
      </div>

      {/* SLA & Working Hours Banner */}
      {slaQuery.data && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Clock className="size-4 text-primary" />
                <span>
                  IST Working Hours: {slaQuery.data.workingHours.start}–
                  {slaQuery.data.workingHours.end} (Mon–Sat)
                </span>
              </div>
              <span className="text-muted-foreground">
                Untouched Lead SLA Alert threshold:
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="sla-minutes-input" className="sr-only">
                SLA minutes
              </Label>
              <Input
                id="sla-minutes-input"
                type="number"
                min={1}
                max={1440}
                className="h-8 w-20 text-xs"
                value={slaInput || String(slaQuery.data.slaMinutes)}
                onChange={(e) => setSlaInput(e.target.value)}
              />
              <span className="text-muted-foreground">min</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={slaMutation.isPending}
                onClick={() => void handleSaveSla()}
              >
                Save SLA
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="rules" className="space-y-4">
        <TabsList>
          <TabsTrigger value="rules">Rules ({rules.length})</TabsTrigger>
          <TabsTrigger value="runs">Execution Log</TabsTrigger>
          <TabsTrigger value="jobs">Scheduled Jobs</TabsTrigger>
        </TabsList>

        <TabsContent value="rules" className="space-y-3">
          {rules.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-muted-foreground">
                No automation rules configured yet. Create your first rule above.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {rules.map((rule) => (
                <Card
                  key={rule.id}
                  data-testid={`automation-rule-card-${rule.id}`}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="text-sm font-semibold">
                          {rule.name}
                        </CardTitle>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {rule.trigger}
                          </Badge>
                          <Badge
                            variant={rule.isEnabled ? "success" : "secondary"}
                            className="text-[10px]"
                          >
                            {rule.isEnabled ? "Active" : "Paused"}
                          </Badge>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.isEnabled}
                        aria-label={`Toggle ${rule.name}`}
                        disabled={toggleMutation.isPending}
                        onClick={() => void handleToggleRule(rule)}
                        className={cn(
                          "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                          rule.isEnabled
                            ? "border-emerald-600 bg-emerald-600"
                            : "border-input bg-muted",
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block size-3.5 transform rounded-full bg-white shadow transition-transform",
                            rule.isEnabled ? "translate-x-4" : "translate-x-0.5",
                          )}
                        />
                      </button>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs">
                    {rule.description && (
                      <p className="text-muted-foreground">{rule.description}</p>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {rule.actions.map((a, idx) => (
                        <Badge key={idx} variant="secondary" className="text-[10px]">
                          {String(a.type)}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
                      <span>
                        Runs: <strong>{formatNumberIN(rule.runsCount)}</strong>
                        {rule.lastRunAt
                          ? ` • Last: ${formatDateTimeIN(rule.lastRunAt)}`
                          : ""}
                      </span>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => setDryRunRule(rule)}
                          data-testid={`dry-run-rule-btn-${rule.id}`}
                        >
                          <FlaskConical className="mr-1 size-3" />
                          Test on a lead
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={`Edit ${rule.name}`}
                          onClick={() => {
                            setEditingRule(rule);
                            setBuilderOpen(true);
                          }}
                        >
                          <Edit3 className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          aria-label={`Delete ${rule.name}`}
                          disabled={deleteMutation.isPending}
                          onClick={() => void handleDeleteRule(rule)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="runs">
          <RunsLogTab rules={rules} />
        </TabsContent>

        <TabsContent value="jobs">
          <ScheduledJobsTab />
        </TabsContent>
      </Tabs>

      {builderOpen && (
        <RuleBuilderDialog
          key={editingRule?.id ?? "create"}
          open={builderOpen}
          onOpenChange={setBuilderOpen}
          editingRule={editingRule}
        />
      )}

      <DryRunDialog rule={dryRunRule} onClose={() => setDryRunRule(null)} />
    </div>
  );
}
