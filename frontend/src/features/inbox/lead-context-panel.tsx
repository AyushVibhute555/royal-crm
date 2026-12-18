"use client";

import { useState } from "react";
import {
  CalendarPlus,
  ExternalLink,
  ListTodo,
  Lock,
  MapPin,
  Plus,
  Sparkles,
  Tag,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScheduleVisitDialog } from "@/features/visits/schedule-visit-dialog";
import type { InboxDetailResponse } from "@/lib/api-client";
import { formatDateTimeIN, formatIndianCompact } from "@/lib/format";
import {
  useQuickStageFromInboxMutation,
  useQuickTaskFromInboxMutation,
} from "./queries";

const STAGES: Array<{ value: string; label: string }> = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "qualified", label: "Qualified" },
  { value: "visit_scheduled", label: "Visit Scheduled" },
  { value: "visited", label: "Visited" },
  { value: "negotiation", label: "Negotiation" },
  { value: "booked", label: "Booked" },
  { value: "lost", label: "Lost" },
];

export function LeadContextPanel({
  conversationId,
  leadContext,
}: {
  conversationId: string;
  leadContext: InboxDetailResponse["leadContext"];
}) {
  const stageMutation = useQuickStageFromInboxMutation();
  const taskMutation = useQuickTaskFromInboxMutation();

  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState("budget_mismatch");
  const [lostNote, setLostNote] = useState("");
  const [visitDialogOpen, setVisitDialogOpen] = useState(false);

  const [taskTitle, setTaskTitle] = useState("");
  const [taskType, setTaskType] = useState<
    "call" | "whatsapp" | "visit_prep" | "document" | "follow_up"
  >("follow_up");
  const [taskDue, setTaskDue] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return tomorrow.toISOString().slice(0, 16);
  });

  if (!leadContext) {
    return (
      <div className="flex h-full items-center justify-center border-l border-border bg-card p-6 text-center text-xs text-muted-foreground">
        This conversation is not linked to a CRM lead record yet.
      </div>
    );
  }

  const handleStageSelect = async (nextStage: string) => {
    if (nextStage === leadContext.stage) return;
    if (nextStage === "lost") {
      setLostModalOpen(true);
      return;
    }
    try {
      await stageMutation.mutateAsync({
        conversationId,
        stage: nextStage as NonNullable<typeof leadContext>["stage"],
      });
      toast.success(`Stage updated to ${nextStage}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stage update failed");
    }
  };

  const handleConfirmLost = async () => {
    try {
      await stageMutation.mutateAsync({
        conversationId,
        stage: "lost",
        lostReason,
        lostNote: lostNote.trim() || undefined,
      });
      setLostModalOpen(false);
      toast.success("Lead marked as Lost");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark Lost");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      toast.error("Enter a task title");
      return;
    }
    try {
      await taskMutation.mutateAsync({
        conversationId,
        title: taskTitle.trim(),
        taskType,
        dueAt: new Date(taskDue).toISOString(),
      });
      setTaskTitle("");
      toast.success("Follow-up task added");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create task");
    }
  };

  return (
    <div
      className="flex h-full flex-col overflow-y-auto border-l border-border bg-card p-3.5 text-xs space-y-4"
      data-testid="inbox-context-panel"
    >
      {/* Header + full lead link */}
      <div className="space-y-2 border-b border-border pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {leadContext.fullName}
            </h3>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <MapPin className="size-3" />
              <span>{leadContext.locality ?? "Locality unset"}</span>
            </div>
          </div>
          <Link
            href={`/leads/${leadContext.leadId}`}
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
          >
            Full Lead
            <ExternalLink className="size-3" />
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={
              leadContext.scoreBand === "hot"
                ? "destructive"
                : leadContext.scoreBand === "warm"
                  ? "warning"
                  : "outline"
            }
          >
            <Sparkles className="mr-1 size-3" />
            {leadContext.scoreBand.toUpperCase()} {leadContext.score}
          </Badge>
          <Badge variant="outline" className="capitalize">
            {leadContext.source}
          </Badge>
          <Badge variant="outline" className="uppercase">
            {leadContext.preferredLanguage}
          </Badge>
        </div>
      </div>

      {/* Stage selector */}
      <div className="space-y-1.5">
        <Label htmlFor="inbox-lead-stage" className="text-[11px] text-muted-foreground">
          Pipeline Stage
        </Label>
        <select
          id="inbox-lead-stage"
          className="h-8 w-full rounded border border-input bg-background px-2 text-xs capitalize"
          value={leadContext.stage}
          disabled={stageMutation.isPending}
          onChange={(e) => void handleStageSelect(e.target.value)}
        >
          {STAGES.map((st) => (
            <option key={st.value} value={st.value}>
              {st.label}
            </option>
          ))}
        </select>
        {leadContext.ownerName && (
          <div className="text-[11px] text-muted-foreground">
            Advisor: <span className="font-medium text-foreground">{leadContext.ownerName}</span>
          </div>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-1 h-7 w-full justify-start text-[11px]"
          onClick={() => setVisitDialogOpen(true)}
        >
          <CalendarPlus className="mr-1.5 h-3.5 w-3.5 text-primary" />
          Schedule Site Visit
        </Button>
      </div>

      {/* Budget & Project + RERA */}
      <div className="space-y-1.5 rounded-md border border-border bg-muted/25 p-2.5">
        <div className="font-medium text-foreground">
          {leadContext.projectName ?? "Project preference unset"}
        </div>
        {leadContext.projectReraStatus === "registered" ? (
          <div className="text-[11px] text-muted-foreground">
            RERA:{" "}
            <span className="font-mono text-foreground">
              {leadContext.projectReraNumber ?? "Missing RERA number"}
            </span>
          </div>
        ) : leadContext.projectReraStatus === "not_applicable" ? (
          <div className="text-[11px] text-muted-foreground">
            RERA: Not applicable (as declared by company)
          </div>
        ) : null}
        {(leadContext.budgetMinInr || leadContext.budgetMaxInr) && (
          <div className="text-[11px] text-muted-foreground">
            Budget:{" "}
            <span className="font-medium text-foreground">
              {formatIndianCompact(leadContext.budgetMinInr ?? 0)}
              {leadContext.budgetMaxInr
                ? ` – ${formatIndianCompact(leadContext.budgetMaxInr)}`
                : ""}
            </span>
          </div>
        )}
      </div>

      {/* Consent status */}
      <div className="space-y-1.5 rounded-md border border-border bg-muted/25 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Consent Status
          </span>
          <Badge
            variant={
              leadContext.consentStatus === "granted"
                ? "success"
                : leadContext.consentStatus === "legacy_unverified"
                  ? "warning"
                  : "destructive"
            }
          >
            {leadContext.consentStatus}
          </Badge>
        </div>
        {!leadContext.marketingConsentAllowed && leadContext.marketingConsentReason && (
          <p className="text-[11px] text-muted-foreground">
            {leadContext.marketingConsentReason}
          </p>
        )}
      </div>

      {/* Attribution */}
      {(leadContext.campaignName || leadContext.utmSummary) && (
        <div className="space-y-1 rounded-md border border-border bg-muted/25 p-2.5">
          <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Tag className="size-3" />
            Attribution
          </div>
          {leadContext.campaignName && (
            <div className="text-[11px] font-medium text-foreground">
              {leadContext.campaignName}
            </div>
          )}
          {leadContext.utmSummary && (
            <div className="break-all font-mono text-[10px] text-muted-foreground">
              {leadContext.utmSummary}
            </div>
          )}
        </div>
      )}

      {/* Plots & Active Holds */}
      <div className="space-y-1.5 rounded-md border border-border bg-muted/25 p-2.5">
        <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <Lock className="size-3" />
          Interested Plots &amp; Active Holds
        </div>
        {leadContext.heldPlots.length === 0 && leadContext.interestedPlots.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            No plots held or shortlisted yet.
          </p>
        ) : (
          <ul className="space-y-1">
            {leadContext.heldPlots.map((h) => (
              <li
                key={h.holdId}
                className="flex items-center justify-between rounded bg-card px-2 py-1 text-[11px] border border-border"
              >
                <span className="font-medium">{h.assetLabel}</span>
                <span className="text-[10px] text-amber-700 dark:text-amber-300">
                  Held until {formatDateTimeIN(h.expiresAt)}
                </span>
              </li>
            ))}
            {leadContext.interestedPlots.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between text-[11px] text-muted-foreground"
              >
                <span>Plot {p.plotNumber}</span>
                <span className="capitalize">{p.status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Tasks & Quick Create Task */}
      <div className="space-y-2 rounded-md border border-border bg-muted/25 p-2.5">
        <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <ListTodo className="size-3" />
          Follow-up Tasks ({leadContext.tasks.length})
        </div>

        <form onSubmit={(e) => void handleCreateTask(e)} className="space-y-1.5">
          <Input
            aria-label="Quick task title"
            placeholder="Add follow-up task..."
            className="h-7 text-xs"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
          />
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Quick task type"
              className="h-7 flex-1 rounded border border-input bg-background px-1.5 text-[11px]"
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as typeof taskType)}
            >
              <option value="follow_up">Follow-up</option>
              <option value="call">Call</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="visit_prep">Visit prep</option>
              <option value="document">Document</option>
            </select>
            <Input
              aria-label="Quick task due"
              type="datetime-local"
              className="h-7 w-36 text-[10px]"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              className="h-7 px-2"
              disabled={taskMutation.isPending}
              aria-label="Create quick task"
            >
              <Plus className="size-3.5" />
            </Button>
          </div>
        </form>

        {leadContext.tasks.length > 0 && (
          <ul className="space-y-1 pt-1">
            {leadContext.tasks.slice(0, 5).map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2 py-1 text-[11px]"
              >
                <span className="truncate font-medium">{t.title}</span>
                <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                  {t.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Lost Reason Modal */}
      <Dialog open={lostModalOpen} onOpenChange={setLostModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark Lead as Lost</DialogTitle>
            <DialogDescription>
              A reason is required whenever a lead moves to Lost.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label htmlFor="inbox-lost-reason">Reason</Label>
              <select
                id="inbox-lost-reason"
                className="h-8 w-full rounded border border-input bg-background px-2"
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
              >
                <option value="budget_mismatch">Budget mismatch</option>
                <option value="location_mismatch">Location mismatch</option>
                <option value="competitor_bought">Bought with competitor</option>
                <option value="not_responsive">Unresponsive</option>
                <option value="loan_rejected">Loan rejected</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="inbox-lost-note">Notes (optional)</Label>
              <Input
                id="inbox-lost-note"
                value={lostNote}
                onChange={(e) => setLostNote(e.target.value)}
                placeholder="Context for reporting..."
              />
              <p className="text-[11px] text-muted-foreground">
                Do not enter personal data in notes.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLostModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={stageMutation.isPending}
              onClick={() => void handleConfirmLost()}
            >
              Confirm Lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ScheduleVisitDialog
        open={visitDialogOpen}
        onOpenChange={setVisitDialogOpen}
        defaultLeadId={leadContext.leadId}
        defaultLeadName={leadContext.fullName}
      />
    </div>
  );
}
