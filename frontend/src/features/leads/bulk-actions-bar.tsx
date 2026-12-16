"use client";

import { useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/textarea";
import type { LeadOptionsResponse } from "@/lib/api-client";
import { formatNumberIN } from "@/lib/format";
import { LEAD_STAGES, LOST_REASONS } from "./constants";
import { useBulkLeadsMutation } from "./queries";

interface BulkActionsBarProps {
  selectedIds: string[];
  isAgent: boolean;
  options?: LeadOptionsResponse;
  onClearSelection: () => void;
}

export function BulkActionsBar({
  selectedIds,
  isAgent,
  options,
  onClearSelection,
}: BulkActionsBarProps) {
  const [action, setAction] = useState<"assign" | "change_stage" | "add_tag">(
    isAgent ? "change_stage" : "assign",
  );
  const [ownerId, setOwnerId] = useState("");
  const [stage, setStage] = useState("contacted");
  const [lostReason, setLostReason] = useState("budget_mismatch");
  const [tag, setTag] = useState("");

  const bulkMutation = useBulkLeadsMutation();

  if (selectedIds.length === 0) {
    return null;
  }

  const handleApply = async () => {
    try {
      if (action === "assign") {
        if (!ownerId) {
          toast.error("Choose an advisor first");
          return;
        }
        const res = await bulkMutation.mutateAsync({
          leadIds: selectedIds,
          action: "assign",
          ownerId,
        });
        toast.success(`Assigned ${res.updatedCount} lead(s)`);
      } else if (action === "change_stage") {
        const res = await bulkMutation.mutateAsync({
          leadIds: selectedIds,
          action: "change_stage",
          stage: stage as never,
          ...(stage === "lost" ? { lostReason } : {}),
        });
        toast.success(`Updated stage for ${res.updatedCount} lead(s)`);
      } else {
        if (!tag.trim()) {
          toast.error("Enter a tag name");
          return;
        }
        const res = await bulkMutation.mutateAsync({
          leadIds: selectedIds,
          action: "add_tag",
          tag: tag.trim(),
        });
        toast.success(`Tagged ${res.updatedCount} lead(s)`);
      }
      onClearSelection();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk update failed");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
      <div className="flex items-center gap-1.5 font-medium text-foreground">
        <CheckCircle2 className="h-4 w-4 text-primary" />
        <span>{formatNumberIN(selectedIds.length)} selected</span>
      </div>

      <NativeSelect
        aria-label="Bulk action"
        className="h-8 w-36 text-xs"
        value={action}
        onChange={(e) =>
          setAction(e.target.value as "assign" | "change_stage" | "add_tag")
        }
      >
        {!isAgent && <option value="assign">Assign advisor</option>}
        <option value="change_stage">Change stage</option>
        <option value="add_tag">Add tag</option>
      </NativeSelect>

      {action === "assign" && !isAgent && (
        <NativeSelect
          aria-label="Bulk owner"
          className="h-8 w-44 text-xs"
          value={ownerId}
          onChange={(e) => setOwnerId(e.target.value)}
        >
          <option value="">Select advisor...</option>
          {(options?.owners ?? [])
            .filter((o) => o.role !== "marketing")
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
        </NativeSelect>
      )}

      {action === "change_stage" && (
        <>
          <NativeSelect
            aria-label="Bulk stage"
            className="h-8 w-40 text-xs"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          >
            {LEAD_STAGES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          {stage === "lost" && (
            <NativeSelect
              aria-label="Bulk lost reason"
              className="h-8 w-48 text-xs"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
            >
              {LOST_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </>
      )}

      {action === "add_tag" && (
        <Input
          aria-label="Bulk tag"
          placeholder="e.g. weekend-visit"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          className="h-8 w-44 text-xs"
        />
      )}

      <Button
        type="button"
        size="sm"
        className="h-8 text-xs"
        disabled={bulkMutation.isPending}
        onClick={() => void handleApply()}
      >
        {bulkMutation.isPending ? "Applying..." : "Apply"}
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ml-auto h-8 px-2 text-xs"
        onClick={onClearSelection}
      >
        <X className="h-3.5 w-3.5" />
        Clear
      </Button>
    </div>
  );
}
