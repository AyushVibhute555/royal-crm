"use client";

import { useState } from "react";
import { Bookmark, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SavedViewItem } from "@/lib/api-client";
import {
  useCreateSavedViewMutation,
  useDeleteSavedViewMutation,
  type LeadsFilterState,
} from "./queries";

interface SavedViewsBarProps {
  views: SavedViewItem[];
  activeViewId: string | null;
  filters: LeadsFilterState;
  visibleColumns: string[];
  onApplyView: (view: SavedViewItem) => void;
  onResetAll: () => void;
}

export function SavedViewsBar({
  views,
  activeViewId,
  filters,
  visibleColumns,
  onApplyView,
  onResetAll,
}: SavedViewsBarProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const createView = useCreateSavedViewMutation();
  const deleteView = useDeleteSavedViewMutation();

  const handleSave = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast.error("Enter at least 2 characters for the view name");
      return;
    }
    try {
      const created = await createView.mutateAsync({
        name: trimmed,
        filtersJson: {
          ...(filters.q ? { q: filters.q } : {}),
          ...(filters.stage ? { stage: filters.stage } : {}),
          ...(filters.source ? { source: filters.source } : {}),
          ...(filters.projectId ? { projectId: filters.projectId } : {}),
          ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
          ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
          ...(filters.locality ? { locality: filters.locality } : {}),
          ...(filters.tag ? { tag: filters.tag } : {}),
          ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
          ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
        },
        columnsJson: visibleColumns,
        sortJson: {
          sortBy: filters.sortBy,
          sortDir: filters.sortDir,
        },
      });
      toast.success(`Saved view "${created.name}"`);
      setName("");
      setCreating(false);
      onApplyView(created);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save view");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onResetAll}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
          activeViewId === null
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border bg-card text-muted-foreground hover:text-foreground"
        }`}
      >
        All leads
      </button>

      {views.map((view) => {
        const active = activeViewId === view.id;
        return (
          <div
            key={view.id}
            className={`inline-flex items-center rounded-full border text-xs font-medium transition-colors ${
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <button
              type="button"
              onClick={() => onApplyView(view)}
              className="inline-flex items-center gap-1.5 px-3 py-1"
            >
              <Bookmark className="h-3 w-3" />
              {view.name}
            </button>
            {view.isOwner && !view.isShared && (
              <button
                type="button"
                aria-label={`Delete view ${view.name}`}
                onClick={async () => {
                  try {
                    await deleteView.mutateAsync(view.id);
                    toast.success("View deleted");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete");
                  }
                }}
                className="mr-1.5 rounded-full p-0.5 opacity-70 hover:opacity-100"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}

      {creating ? (
        <div className="flex items-center gap-1.5">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="View name..."
            className="h-7 w-40 text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                void handleSave();
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={createView.isPending}
            onClick={() => void handleSave()}
          >
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setCreating(false);
              setName("");
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2.5 text-xs text-muted-foreground"
          onClick={() => setCreating(true)}
        >
          <Plus className="h-3.5 w-3.5" />
          Save view
        </Button>
      )}
    </div>
  );
}
