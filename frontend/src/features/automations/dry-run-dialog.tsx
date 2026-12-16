"use client";

import { useState } from "react";
import { CheckCircle2, FlaskConical, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/textarea";
import type { AutomationRuleItem, DryRunRuleResponse } from "@/lib/api-client";
import { useLeadsListQuery } from "@/features/leads/queries";
import { useDryRunRuleMutation } from "./queries";

export function DryRunDialog({
  rule,
  onClose,
}: {
  rule: AutomationRuleItem | null;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [sampleMessageBody, setSampleMessageBody] = useState("");
  const [result, setResult] = useState<DryRunRuleResponse | null>(null);

  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 20,
    q: search.trim() || undefined,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const dryRunMut = useDryRunRuleMutation();

  const items = leadsQuery.data?.items ?? [];
  const activeLeadId = selectedLeadId || items[0]?.id || "";

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rule || !activeLeadId) {
      toast.error("Select a lead to simulate");
      return;
    }
    try {
      const res = await dryRunMut.mutateAsync({
        ruleId: rule.id,
        leadId: activeLeadId,
        ...(sampleMessageBody.trim()
          ? { sampleMessageBody: sampleMessageBody.trim() }
          : {}),
      });
      setResult(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dry-run failed");
    }
  };

  return (
    <Dialog
      open={Boolean(rule)}
      onOpenChange={(o) => {
        if (!o) {
          setResult(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogTitle className="flex items-center gap-2">
          <FlaskConical className="size-4 text-primary" />
          Test Rule on a Lead (Dry Run)
        </DialogTitle>
        <DialogDescription>
          Evaluates <strong>{rule?.name}</strong> against a real lead with zero database changes or outbound messages.
        </DialogDescription>

        <form onSubmit={(e) => void handleRun(e)} className="mt-3 space-y-3 text-xs">
          <div className="space-y-1">
            <Label htmlFor="dryrun-lead-search">Search Lead</Label>
            <Input
              id="dryrun-lead-search"
              placeholder="Search lead name or locality..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="dryrun-lead-select">Target Lead *</Label>
            <NativeSelect
              id="dryrun-lead-select"
              value={activeLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
            >
              {items.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.fullName} ({l.stage} · {l.source})
                </option>
              ))}
            </NativeSelect>
          </div>

          {rule?.trigger === "message_received" && (
            <div className="space-y-1">
              <Label htmlFor="dryrun-msg">Sample Customer Message</Label>
              <Input
                id="dryrun-msg"
                placeholder="e.g., What is the corner plot price and NRI loan option?"
                value={sampleMessageBody}
                onChange={(e) => setSampleMessageBody(e.target.value)}
              />
            </div>
          )}

          <Button
            type="submit"
            size="sm"
            disabled={dryRunMut.isPending || !activeLeadId}
            data-testid="execute-dry-run-btn"
          >
            {dryRunMut.isPending ? "Evaluating..." : "Run Dry Test"}
          </Button>
        </form>

        {result && (
          <div
            className="mt-4 space-y-3 rounded-md border border-border bg-muted/30 p-3 text-xs"
            data-testid="dry-run-result-panel"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">
                Decision: {result.leadName}
              </span>
              <Badge variant={result.wouldMatch ? "success" : "secondary"}>
                {result.wouldMatch ? "Would Trigger" : "Would Skip"}
              </Badge>
            </div>

            {result.checks.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-muted-foreground">
                  Condition Checks
                </div>
                {result.checks.map((c, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    {c.passed ? (
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                    )}
                    <span>
                      <strong>{c.key}:</strong> {c.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">
                Planned Steps
              </div>
              {result.plannedSteps.map((s, idx) => (
                <div key={idx} className="rounded border border-border bg-card px-2 py-1">
                  <span className="font-mono font-semibold">
                    {String(s.action.type)}
                  </span>{" "}
                  — {s.detail}
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
