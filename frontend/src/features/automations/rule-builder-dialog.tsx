"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/textarea";
import type { AutomationRuleItem } from "@/lib/api-client";
import {
  useCreateAutomationRuleMutation,
  useUpdateAutomationRuleMutation,
} from "./queries";

const TRIGGERS: Array<{ value: AutomationRuleItem["trigger"]; label: string }> = [
  { value: "lead_created", label: "Lead Created" },
  { value: "stage_changed", label: "Stage Changed" },
  { value: "message_received", label: "Inbound Message Received" },
  { value: "no_activity_for", label: "No Activity / SLA Elapsed" },
  { value: "visit_in", label: "Upcoming Site Visit" },
  { value: "hold_expiring", label: "Plot Hold Expiring" },
  { value: "task_overdue", label: "Task Overdue" },
];

type ActionDraft =
  | { type: "send_template"; templateKey: string }
  | { type: "assign"; strategy: "round_robin" | "by_project" | "by_language" | "by_language_and_round_robin" | "least_loaded" }
  | { type: "create_task"; title: string; taskType: "call" | "whatsapp" | "visit_prep" | "document" | "follow_up"; dueMinutes: number }
  | { type: "change_stage"; stage: "new" | "contacted" | "qualified" | "visit_scheduled" | "visited" | "negotiation" }
  | { type: "add_tag"; tag: string }
  | { type: "notify"; target: "owner" | "manager" | "owner_and_manager" | "assigned_user"; title?: string }
  | { type: "wait"; minutes: number }
  | { type: "release_hold" };

export function RuleBuilderDialog({
  open,
  onOpenChange,
  editingRule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule: AutomationRuleItem | null;
}) {
  const createMut = useCreateAutomationRuleMutation();
  const updateMut = useUpdateAutomationRuleMutation();

  const [name, setName] = useState(editingRule?.name ?? "");
  const [description, setDescription] = useState(editingRule?.description ?? "");
  const [trigger, setTrigger] = useState<AutomationRuleItem["trigger"]>(
    editingRule?.trigger ?? "lead_created",
  );
  const [source, setSource] = useState(
    typeof editingRule?.conditions.source === "string"
      ? editingRule.conditions.source
      : "",
  );
  const [preferredLanguage, setPreferredLanguage] = useState<"" | "en" | "kn" | "hi">(
    (editingRule?.conditions.preferredLanguage as "" | "en" | "kn" | "hi") ?? "",
  );
  const [keywordsText, setKeywordsText] = useState(
    Array.isArray(editingRule?.conditions.keywords)
      ? (editingRule.conditions.keywords as string[]).join(", ")
      : "",
  );
  const [unassignedOnly, setUnassignedOnly] = useState(
    Boolean(editingRule?.conditions.unassignedOnly),
  );
  const [workingHoursOnly, setWorkingHoursOnly] = useState(
    Boolean(editingRule?.conditions.workingHoursOnly),
  );
  const [actions, setActions] = useState<ActionDraft[]>(() => {
    if (editingRule?.actions && editingRule.actions.length > 0) {
      return editingRule.actions as unknown as ActionDraft[];
    }
    return [{ type: "add_tag", tag: "Priority" }];
  });

  const addActionRow = (nextType: ActionDraft["type"]) => {
    switch (nextType) {
      case "send_template":
        setActions((p) => [
          ...p,
          { type: "send_template", templateKey: "welcome_by_language" },
        ]);
        break;
      case "assign":
        setActions((p) => [...p, { type: "assign", strategy: "round_robin" }]);
        break;
      case "create_task":
        setActions((p) => [
          ...p,
          {
            type: "create_task",
            title: "Follow up on WhatsApp enquiry",
            taskType: "follow_up",
            dueMinutes: 120,
          },
        ]);
        break;
      case "change_stage":
        setActions((p) => [...p, { type: "change_stage", stage: "contacted" }]);
        break;
      case "add_tag":
        setActions((p) => [...p, { type: "add_tag", tag: "High Intent" }]);
        break;
      case "notify":
        setActions((p) => [
          ...p,
          { type: "notify", target: "owner_and_manager" },
        ]);
        break;
      case "wait":
        setActions((p) => [...p, { type: "wait", minutes: 60 }]);
        break;
      case "release_hold":
        setActions((p) => [...p, { type: "release_hold" }]);
        break;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || actions.length === 0) {
      toast.error("Rule name and at least one action are required");
      return;
    }

    const keywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const conditions = {
      ...(source ? { source } : {}),
      ...(preferredLanguage ? { preferredLanguage } : {}),
      ...(unassignedOnly ? { unassignedOnly: true } : {}),
      ...(workingHoursOnly ? { workingHoursOnly: true } : {}),
      ...(keywords.length > 0 ? { keywords } : {}),
    };

    try {
      if (editingRule) {
        await updateMut.mutateAsync({
          id: editingRule.id,
          body: {
            name: name.trim(),
            description: description.trim() || null,
            trigger,
            conditions,
            actions,
          },
        });
        toast.success("Automation rule updated");
      } else {
        await createMut.mutateAsync({
          name: name.trim(),
          description: description.trim() || null,
          isEnabled: true,
          trigger,
          conditions,
          actions,
        });
        toast.success("Automation rule created");
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save rule");
    }
  };

  const pending = createMut.isPending || updateMut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogTitle>
          {editingRule ? `Edit Rule: ${editingRule.name}` : "Create Automation Rule"}
        </DialogTitle>
        <DialogDescription>
          Deterministic JSON rule-based workflow evaluated in-house without AI calls.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rule-name">Rule Name *</Label>
              <Input
                id="rule-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., NRI Priority Welcome"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-trigger">Trigger *</Label>
              <NativeSelect
                id="rule-trigger"
                value={trigger}
                onChange={(e) =>
                  setTrigger(e.target.value as AutomationRuleItem["trigger"])
                }
              >
                {TRIGGERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rule-desc">Description</Label>
            <Input
              id="rule-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what this automation does..."
            />
          </div>

          {/* Conditions */}
          <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
            <div className="font-semibold text-foreground">Conditions (AND)</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="cond-source">Lead Source</Label>
                <NativeSelect
                  id="cond-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="">Any Source</option>
                  <option value="meta">Meta</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="landing_page">Landing Page</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="event">Event</option>
                  <option value="referral">Referral</option>
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cond-lang">Language</Label>
                <NativeSelect
                  id="cond-lang"
                  value={preferredLanguage}
                  onChange={(e) =>
                    setPreferredLanguage(e.target.value as "" | "en" | "kn" | "hi")
                  }
                >
                  <option value="">Any Language</option>
                  <option value="en">English</option>
                  <option value="kn">Kannada</option>
                  <option value="hi">Hindi</option>
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cond-keywords">Intent Keywords (comma-separated)</Label>
                <Input
                  id="cond-keywords"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="price, visit, loan, NRI"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={unassignedOnly}
                  onCheckedChange={(v) => setUnassignedOnly(Boolean(v))}
                />
                <span>Only when lead is unassigned</span>
              </label>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={workingHoursOnly}
                  onCheckedChange={(v) => setWorkingHoursOnly(Boolean(v))}
                />
                <span>IST working hours only</span>
              </label>
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-2.5 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-foreground">Actions</span>
              <div className="flex items-center gap-1.5">
                <NativeSelect
                  aria-label="Add action type"
                  className="h-7 text-xs"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addActionRow(e.target.value as ActionDraft["type"]);
                      e.target.value = "";
                    }
                  }}
                >
                  <option value="">+ Add action...</option>
                  <option value="add_tag">Add Tag</option>
                  <option value="assign">Assign Advisor</option>
                  <option value="create_task">Create Task</option>
                  <option value="notify">Send Notification</option>
                  <option value="send_template">Send Template</option>
                  <option value="wait">Wait / Delay</option>
                  <option value="change_stage">Change Stage</option>
                </NativeSelect>
              </div>
            </div>

            <div className="space-y-2">
              {actions.map((act, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/20 px-2.5 py-2"
                >
                  <span className="font-mono font-semibold text-primary">
                    {idx + 1}. {act.type}
                  </span>

                  {act.type === "add_tag" && (
                    <Input
                      className="h-7 w-48 text-xs"
                      value={act.tag}
                      onChange={(e) => {
                        const next = [...actions];
                        next[idx] = { type: "add_tag", tag: e.target.value };
                        setActions(next);
                      }}
                    />
                  )}

                  {act.type === "assign" && (
                    <NativeSelect
                      className="h-7 w-56 text-xs"
                      value={act.strategy}
                      onChange={(e) => {
                        const next = [...actions];
                        next[idx] = {
                          type: "assign",
                          strategy: e.target.value as ActionDraft & { type: "assign" } extends { strategy: infer S } ? S : never,
                        };
                        setActions(next);
                      }}
                    >
                      <option value="round_robin">Round Robin</option>
                      <option value="by_language_and_round_robin">
                        By Language + Round Robin
                      </option>
                      <option value="by_project">By Project</option>
                      <option value="least_loaded">Least Loaded</option>
                    </NativeSelect>
                  )}

                  {act.type === "create_task" && (
                    <Input
                      className="h-7 w-64 text-xs"
                      value={act.title}
                      onChange={(e) => {
                        const next = [...actions];
                        next[idx] = { ...act, title: e.target.value };
                        setActions(next);
                      }}
                    />
                  )}

                  {act.type === "wait" && (
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        min={1}
                        className="h-7 w-24 text-xs"
                        value={act.minutes}
                        onChange={(e) => {
                          const next = [...actions];
                          next[idx] = {
                            type: "wait",
                            minutes: Math.max(1, Number(e.target.value) || 60),
                          };
                          setActions(next);
                        }}
                      />
                      <span className="text-muted-foreground">min</span>
                    </div>
                  )}

                  {actions.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-destructive"
                      onClick={() =>
                        setActions((p) => p.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove action"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending}
              data-testid="save-automation-rule-btn"
            >
              <Plus className="mr-1.5 size-3.5" />
              {pending
                ? "Saving..."
                : editingRule
                  ? "Save Changes"
                  : "Create Rule"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
