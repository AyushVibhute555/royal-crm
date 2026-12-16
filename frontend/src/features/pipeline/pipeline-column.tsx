"use client";

import { useDroppable } from "@dnd-kit/core";
import { Button } from "@/components/ui/button";
import type { PipelineCardItem, PipelineColumnItem } from "@/lib/api-client";
import { formatIndianCompact, formatNumberIN } from "@/lib/format";
import { PipelineCard } from "./pipeline-card";

interface PipelineColumnProps {
  column: PipelineColumnItem;
  isAgent: boolean;
  loadingMore: boolean;
  onLoadMore: (stage: string, offset: number) => void;
  onOpenLead: (id: string) => void;
  onRequestStageMove: (card: PipelineCardItem, targetStage: string) => void;
}

export function PipelineColumn({
  column,
  isAgent,
  loadingMore,
  onLoadMore,
  onOpenLead,
  onRequestStageMove,
}: PipelineColumnProps) {
  const { isOver, setNodeRef } = useDroppable({
    id: column.stage,
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={`${column.label} stage column`}
      data-testid={`pipeline-column-${column.stage}`}
      className={`flex w-72 shrink-0 flex-col rounded-lg border transition-colors ${
        isOver
          ? "border-primary bg-primary/5"
          : "border-border bg-muted/30"
      }`}
    >
      <header className="flex items-center justify-between border-b border-border bg-card/80 px-3 py-2.5 rounded-t-lg">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
              {column.label}
            </h2>
            <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
              {formatNumberIN(column.totalCount)}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatIndianCompact(column.totalValueInr)}
          </div>
        </div>
      </header>

      <div className="flex max-h-[68vh] flex-1 flex-col gap-2 overflow-y-auto p-2.5">
        {column.items.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            No leads in {column.label}
          </div>
        ) : (
          column.items.map((card) => (
            <PipelineCard
              key={card.id}
              card={card}
              isAgent={isAgent}
              onOpenLead={onOpenLead}
              onRequestStageMove={onRequestStageMove}
            />
          ))
        )}

        {column.hasMore && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingMore}
            onClick={() => onLoadMore(column.stage, column.items.length)}
            className="mt-1 h-8 w-full text-xs"
          >
            {loadingMore
              ? "Loading..."
              : `Load more (${formatNumberIN(column.totalCount - column.items.length)} left)`}
          </Button>
        )}
      </div>
    </section>
  );
}
