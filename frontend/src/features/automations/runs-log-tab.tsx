"use client";

import { useState } from "react";
import { AlertCircle, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { AutomationRuleItem, AutomationRunItem } from "@/lib/api-client";
import { formatDateTimeIN, formatNumberIN } from "@/lib/format";
import { useAutomationRunsQuery, useScheduledJobsQuery } from "./queries";

function statusBadge(status: AutomationRunItem["status"]) {
  if (status === "success") {
    return <Badge variant="success">Success</Badge>;
  }
  if (status === "failed") {
    return <Badge variant="destructive">Failed</Badge>;
  }
  return <Badge variant="secondary">Skipped</Badge>;
}

export function RunsLogTab({ rules }: { rules: AutomationRuleItem[] }) {
  const [ruleId, setRuleId] = useState("");
  const [status, setStatus] = useState<"" | "success" | "skipped" | "failed">("");
  const [selectedRun, setSelectedRun] = useState<AutomationRunItem | null>(null);

  const runsQuery = useAutomationRunsQuery({
    ...(ruleId ? { ruleId } : {}),
    ...(status ? { status } : {}),
    page: 1,
  });

  if (runsQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (runsQuery.isError) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-destructive">
          <AlertCircle className="size-4" />
          <span>{runsQuery.error.message}</span>
        </CardContent>
      </Card>
    );
  }

  const data = runsQuery.data!;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Executed (Success)</div>
            <div className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {formatNumberIN(data.statusCounts.success)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Skipped</div>
            <div className="mt-1 text-2xl font-semibold">
              {formatNumberIN(data.statusCounts.skipped)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">Failed</div>
            <div className="mt-1 text-2xl font-semibold text-destructive">
              {formatNumberIN(data.statusCounts.failed)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Execution Log</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter runs by rule"
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={ruleId}
                onChange={(e) => setRuleId(e.target.value)}
              >
                <option value="">All Rules</option>
                {rules.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter runs by status"
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={status}
                onChange={(e) =>
                  setStatus(
                    e.target.value as "" | "success" | "skipped" | "failed",
                  )
                }
              >
                <option value="">All Statuses</option>
                <option value="success">Success</option>
                <option value="skipped">Skipped</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {data.items.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No automation executions recorded for the selected filters yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Rule</th>
                    <th className="py-2 pr-3">Trigger</th>
                    <th className="py-2 pr-3">Lead</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Outcome</th>
                    <th className="py-2 pr-3">Executed (IST)</th>
                    <th className="py-2 text-right">Trace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((run) => (
                    <tr key={run.id} className="hover:bg-muted/30">
                      <td className="py-2 pr-3 font-medium">{run.ruleName}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {run.trigger}
                      </td>
                      <td className="py-2 pr-3">{run.leadName ?? "Org-wide"}</td>
                      <td className="py-2 pr-3">{statusBadge(run.status)}</td>
                      <td className="max-w-xs truncate py-2 pr-3 text-muted-foreground">
                        {run.outcome}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {formatDateTimeIN(run.executedAt)}
                      </td>
                      <td className="py-2 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setSelectedRun(run)}
                        >
                          <Eye className="mr-1 size-3" />
                          Trace
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedRun)}
        onOpenChange={(o) => !o && setSelectedRun(null)}
      >
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogTitle>Execution Trace: {selectedRun?.ruleName}</DialogTitle>
          <DialogDescription>{selectedRun?.outcome}</DialogDescription>
          {selectedRun && (
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <div className="mb-1 font-semibold">Inputs</div>
                <pre className="overflow-x-auto rounded border border-border bg-muted/40 p-2.5 text-[11px]">
                  {JSON.stringify(selectedRun.inputs ?? {}, null, 2)}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-semibold">Decisions &amp; Steps</div>
                <pre className="overflow-x-auto rounded border border-border bg-muted/40 p-2.5 text-[11px]">
                  {JSON.stringify(selectedRun.decisions ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ScheduledJobsTab() {
  const jobsQuery = useScheduledJobsQuery();

  if (jobsQuery.isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }
  if (jobsQuery.isError) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          {jobsQuery.error.message}
        </CardContent>
      </Card>
    );
  }

  const items = jobsQuery.data?.items ?? [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Scheduled Jobs Queue</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No delayed or cadence jobs queued yet. Jobs appear here after Wait steps or scheduler sweeps.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Job Type</th>
                  <th className="py-2 pr-3">Idempotency Key</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Run At (IST)</th>
                  <th className="py-2">Completed (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((job) => (
                  <tr key={job.id}>
                    <td className="py-2 pr-3 font-medium">{job.jobType}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">
                      {job.idempotencyKey}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          job.status === "completed"
                            ? "success"
                            : job.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {job.status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">{formatDateTimeIN(job.runAt)}</td>
                    <td className="py-2">
                      {job.completedAt ? formatDateTimeIN(job.completedAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
