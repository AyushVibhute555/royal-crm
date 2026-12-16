"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { LeadBookingsAndDocsCard } from "@/features/bookings/lead-documents-card";
import type { LeadDetailResponse } from "@/lib/api-client";
import { formatIndianCompact } from "@/lib/format";
import { useHoldCountdown } from "@/lib/units";
import {
  BUYER_TYPES,
  PREFERRED_LANGUAGES,
  TASK_TYPES,
  formatSourceLabel,
} from "./constants";
import {
  leadsKeys,
  useAddNoteMutation,
  useCreateTaskMutation,
  useDeleteTaskMutation,
  useUpdateTaskMutation,
} from "./queries";

function HeldUnitRow({
  unit,
  serverNow,
  onExpired,
}: {
  unit: LeadDetailResponse["heldUnits"][number];
  serverNow: string;
  onExpired: () => void;
}) {
  const countdown = useHoldCountdown(unit.expiresAt, serverNow, onExpired);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-warning/30 bg-warning/5 px-2.5 py-2">
      <div>
        <Link
          href={`/inventory/${unit.projectId}`}
          className="font-semibold text-foreground hover:text-primary hover:underline"
        >
          {unit.assetType === "plot" ? "Plot" : "Parcel"} {unit.unitCode}
        </Link>
        <div className="text-[11px] text-muted-foreground">
          {unit.projectName} • {Math.round(unit.areaSqft)} sq ft •{" "}
          {formatIndianCompact(unit.totalPriceInr)}
        </div>
      </div>
      <Badge variant="warning" className="font-mono text-[11px]">
        <Clock className="h-3 w-3" />
        {countdown.formatted}
      </Badge>
    </div>
  );
}

interface LeadDetailTabsProps {
  detail: LeadDetailResponse;
  onOpenCostSheet?: () => void;
}

function formatDateTimeIN(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LeadDetailTabs({
  detail,
  onOpenCostSheet,
}: LeadDetailTabsProps) {
  const { lead } = detail;
  const qc = useQueryClient();

  const [noteText, setNoteText] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskType, setTaskType] = useState<
    "call" | "whatsapp_followup" | "site_visit_prep" | "document_collection" | "other"
  >("call");
  const [taskDue, setTaskDue] = useState(() => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    return tomorrow.toISOString().slice(0, 16);
  });

  const addNote = useAddNoteMutation(lead.id);
  const createTask = useCreateTaskMutation(lead.id);
  const updateTask = useUpdateTaskMutation(lead.id);
  const deleteTask = useDeleteTaskMutation(lead.id);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      await addNote.mutateAsync(noteText.trim());
      setNoteText("");
      toast.success("Note added to timeline");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save note");
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskTitle.trim().length < 2) {
      toast.error("Enter a task title");
      return;
    }
    try {
      await createTask.mutateAsync({
        title: taskTitle.trim(),
        taskType,
        dueAt: new Date(taskDue).toISOString(),
      });
      setTaskTitle("");
      toast.success("Follow-up task scheduled");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add task");
    }
  };

  return (
    <Tabs defaultValue="overview" className="w-full">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="conversation">Conversation</TabsTrigger>
        <TabsTrigger value="tasks">Tasks ({detail.tasks.length})</TabsTrigger>
        <TabsTrigger value="visits">Site visits</TabsTrigger>
        <TabsTrigger value="notes">Notes ({detail.notes.length})</TabsTrigger>
        <TabsTrigger value="timeline">
          Timeline ({detail.timeline.length})
        </TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-card p-3 text-xs space-y-1.5">
            <div className="font-semibold text-muted-foreground uppercase tracking-wide text-[11px]">
              Buyer profile
            </div>
            <div>
              <span className="text-muted-foreground">Project: </span>
              <span className="font-medium text-foreground">
                {lead.projectName ?? "Undecided"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Locality: </span>
              <span className="font-medium text-foreground">
                {lead.locality ?? "—"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Buyer type: </span>
              <span className="font-medium text-foreground">
                {BUYER_TYPES.find((b) => b.value === lead.buyerType)?.label ??
                  lead.buyerType}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Language: </span>
              <span className="font-medium text-foreground">
                {PREFERRED_LANGUAGES.find(
                  (l) => l.value === lead.preferredLanguage,
                )?.label ?? lead.preferredLanguage}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Budget: </span>
              <span className="font-mono font-medium text-foreground">
                {lead.budgetMinInr ? formatIndianCompact(lead.budgetMinInr) : "?"}{" "}
                –{" "}
                {lead.budgetMaxInr ? formatIndianCompact(lead.budgetMaxInr) : "?"}
              </span>
            </div>
          </div>

          <div className="rounded-md border border-border bg-card p-3 text-xs space-y-1.5">
            <div className="font-semibold text-muted-foreground uppercase tracking-wide text-[11px]">
              Attribution
            </div>
            <div>
              <span className="text-muted-foreground">Source: </span>
              <span className="font-medium text-foreground">
                {formatSourceLabel(detail.attribution.source)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Campaign: </span>
              <span className="font-medium text-foreground">
                {detail.attribution.campaignName ?? "—"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Ad set / Creative: </span>
              <span className="font-medium text-foreground">
                {detail.attribution.adSet ?? "—"} /{" "}
                {detail.attribution.creativeName ?? "—"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Landing page: </span>
              <span className="font-mono text-foreground">
                {detail.attribution.landingPageSlug
                  ? `/${detail.attribution.landingPageSlug}`
                  : "—"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">UTM: </span>
              <span className="font-mono text-muted-foreground">
                {detail.attribution.utmSource ?? "—"} /{" "}
                {detail.attribution.utmMedium ?? "—"} /{" "}
                {detail.attribution.utmCampaign ?? "—"}
                {detail.attribution.utmContent
                  ? ` / ${detail.attribution.utmContent}`
                  : ""}
              </span>
            </div>
            {(detail.attribution.fbclid || detail.attribution.gclid) && (
              <div className="truncate text-[11px] text-muted-foreground">
                {detail.attribution.fbclid
                  ? `fbclid: ${detail.attribution.fbclid}`
                  : ""}
                {detail.attribution.fbclid && detail.attribution.gclid
                  ? " • "
                  : ""}
                {detail.attribution.gclid
                  ? `gclid: ${detail.attribution.gclid}`
                  : ""}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-md border border-border bg-card p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-muted-foreground uppercase tracking-wide text-[11px]">
              Consent &amp; Opt-in Status
            </span>
            <Badge
              variant={
                detail.consent.status === "granted"
                  ? "success"
                  : detail.consent.status === "legacy_unverified"
                    ? "warning"
                    : "destructive"
              }
            >
              {detail.consent.status === "granted"
                ? "Granted"
                : detail.consent.status === "legacy_unverified"
                  ? "Legacy unverified (marketing restricted)"
                  : detail.consent.status === "revoked"
                    ? "Revoked"
                    : "Missing"}
            </Badge>
          </div>
          {detail.consent.noticeText && (
            <p className="text-muted-foreground">
              {detail.consent.noticeText}
            </p>
          )}
        </div>

        <div className="rounded-md border border-border bg-card p-3 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-muted-foreground uppercase tracking-wide text-[11px]">
              Plots ({detail.heldUnits.length} active holds,{" "}
              {detail.interestedPlots.length} shortlisted)
            </span>
            <Link
              href={
                lead.projectId
                  ? `/inventory/${lead.projectId}`
                  : "/inventory"
              }
              className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
            >
              <Lock className="h-3 w-3" />
              Hold a plot
            </Link>
          </div>

          {detail.heldUnits.length > 0 ? (
            <div className="space-y-1.5">
              {detail.heldUnits.map((unit) => (
                <HeldUnitRow
                  key={unit.holdId}
                  unit={unit}
                  serverNow={detail.serverNow}
                  onExpired={() =>
                    void qc.invalidateQueries({
                      queryKey: leadsKeys.detail(lead.id),
                    })
                  }
                />
              ))}
            </div>
          ) : null}

          {detail.interestedPlots.length === 0 && detail.heldUnits.length === 0 ? (
            <p className="text-muted-foreground">
              No plots held or shortlisted yet. Use Hold a plot to reserve an
              available unit on the layout board.
            </p>
          ) : detail.interestedPlots.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {detail.interestedPlots.map((p) => (
                <Badge key={p.id} variant="outline">
                  Plot {p.plotNumber} • {p.areaSqft} sq ft ({p.status})
                </Badge>
              ))}
            </div>
          ) : null}
        </div>

        <LeadBookingsAndDocsCard
          leadId={lead.id}
          onOpenCostSheet={() => onOpenCostSheet?.()}
        />
      </TabsContent>

      <TabsContent value="conversation">
        <div className="rounded-md border border-dashed border-border bg-muted/20 p-6 text-center text-sm">
          <MessageSquare className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
          <div className="font-medium text-foreground">
            WhatsApp &amp; Meta Inbox arrives in M3
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Two-way WhatsApp conversations, templates, and consent history for
            this buyer will render here in the next milestone.
          </p>
        </div>
      </TabsContent>

      <TabsContent value="tasks" className="space-y-4">
        <form
          onSubmit={(e) => void handleAddTask(e)}
          className="grid grid-cols-1 gap-2 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-12"
        >
          <Input
            aria-label="Task title"
            placeholder="Follow-up action (e.g. Call to confirm Saturday site visit)"
            className="sm:col-span-5"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
          />
          <NativeSelect
            aria-label="Task type"
            className="sm:col-span-3"
            value={taskType}
            onChange={(e) => setTaskType(e.target.value as typeof taskType)}
          >
            {TASK_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
          <Input
            aria-label="Task due date"
            type="datetime-local"
            className="sm:col-span-3"
            value={taskDue}
            onChange={(e) => setTaskDue(e.target.value)}
          />
          <Button
            type="submit"
            size="sm"
            className="sm:col-span-1"
            disabled={createTask.isPending}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </form>

        {detail.tasks.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No follow-up tasks scheduled yet.
          </p>
        ) : (
          <div className="space-y-2">
            {detail.tasks.map((task) => {
              const done = task.status === "completed";
              return (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border bg-card p-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div
                      className={`font-medium ${
                        done ? "line-through text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <span>{task.taskType.replace(/_/g, " ")}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Due {formatDateTimeIN(task.dueAt)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={done ? "secondary" : "outline"}
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        void updateTask.mutateAsync({
                          taskId: task.id,
                          status: done ? "open" : "completed",
                        })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {done ? "Reopen" : "Done"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete task ${task.title}`}
                      className="h-7 px-2 text-destructive"
                      onClick={() => void deleteTask.mutateAsync(task.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="visits">
        <div className="rounded-md border border-dashed border-border bg-muted/20 p-6 text-center text-sm">
          <MapPin className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
          <div className="font-medium text-foreground">
            Site visits &amp; GPS check-in arrive in M5
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Scheduled project drives, outcome check-ins, and buyer feedback forms
            will live in this tab.
          </p>
        </div>
      </TabsContent>

      <TabsContent value="notes" className="space-y-4">
        <form onSubmit={(e) => void handleAddNote(e)} className="space-y-2">
          <Textarea
            aria-label="Add advisor note"
            placeholder="Record call outcome, budget feedback, or Vastu preferences..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={addNote.isPending}>
              {addNote.isPending ? "Saving note..." : "Add note"}
            </Button>
          </div>
        </form>

        {detail.notes.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No advisor notes yet.
          </p>
        ) : (
          <div className="space-y-2">
            {detail.notes.map((n) => (
              <div
                key={n.id}
                className="rounded-md border border-border bg-card p-3 text-xs space-y-1"
              >
                <p className="text-foreground">{n.summary}</p>
                <div className="text-muted-foreground">
                  {n.actorName ?? "Advisor"} • {formatDateTimeIN(n.createdAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="timeline">
        <div className="space-y-2">
          {detail.timeline.map((evt) => (
            <div
              key={evt.id}
              className="flex items-start justify-between gap-3 rounded-md border border-border bg-card px-3 py-2 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {evt.eventType.replace(/_/g, " ")}
                  </Badge>
                  <span className="font-medium text-foreground">
                    {evt.summary}
                  </span>
                </div>
                {evt.actorName && (
                  <div className="text-muted-foreground">by {evt.actorName}</div>
                )}
              </div>
              <span className="shrink-0 text-muted-foreground">
                {formatDateTimeIN(evt.createdAt)}
              </span>
            </div>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}
