"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import type { LeadDetailResponse } from "@/lib/api-client";
import { formatIndianCompact } from "@/lib/format";
import {
  BUYER_TYPES,
  PREFERRED_LANGUAGES,
  TASK_TYPES,
  formatSourceLabel,
} from "./constants";
import {
  useAddNoteMutation,
  useCreateTaskMutation,
  useDeleteTaskMutation,
  useUpdateTaskMutation,
} from "./queries";

interface LeadDetailTabsProps {
  detail: LeadDetailResponse;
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

export function LeadDetailTabs({ detail }: LeadDetailTabsProps) {
  const { lead } = detail;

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
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-md border border-border bg-card p-3 text-xs">
          <div className="mb-2 font-semibold text-muted-foreground uppercase tracking-wide text-[11px]">
            Interested plots ({detail.interestedPlots.length})
          </div>
          {detail.interestedPlots.length === 0 ? (
            <p className="text-muted-foreground">
              No plots shortlisted yet. Shortlisting links inventory in M4.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {detail.interestedPlots.map((p) => (
                <Badge key={p.id} variant="outline">
                  Plot {p.plotNumber} • {p.areaSqft} sq.ft ({p.status})
                </Badge>
              ))}
            </div>
          )}
        </div>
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
