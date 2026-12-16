"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AlertCircle, RotateCcw, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import type { PipelineCardItem } from "@/lib/api-client";
import { LEAD_SOURCES } from "../leads/constants";
import { LeadDetailDrawer } from "../leads/lead-detail-drawer";
import { NewLeadsBanner } from "../leads/new-leads-banner";
import { useLeadOptionsQuery } from "../leads/queries";
import { BookingWizardDialog } from "@/features/bookings/booking-wizard-dialog";
import { PipelineCard } from "./pipeline-card";
import { PipelineColumn } from "./pipeline-column";
import { LostReasonDialog } from "./pipeline-dialogs";
import {
  pipelineKeys,
  useLoadMoreColumnMutation,
  useMovePipelineStageMutation,
  usePipelineBoardQuery,
  type PipelineFilterState,
} from "./queries";

interface PipelineWorkspaceProps {
  userRole: string;
}

export function PipelineWorkspace({ userRole }: PipelineWorkspaceProps) {
  const isAgent = userRole === "agent";

  const [filters, setFilters] = useState<PipelineFilterState>({});
  const [searchInput, setSearchInput] = useState("");
  const [activeCard, setActiveCard] = useState<PipelineCardItem | null>(null);
  const [drawerLeadId, setDrawerLeadId] = useState<string | null>(null);
  const [pendingLostCard, setPendingLostCard] =
    useState<PipelineCardItem | null>(null);
  const [pendingBookedCard, setPendingBookedCard] =
    useState<PipelineCardItem | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const clean = searchInput.trim() || undefined;
      setFilters((prev) => (prev.q === clean ? prev : { ...prev, q: clean }));
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const boardQuery = usePipelineBoardQuery(filters);
  const optionsQuery = useLeadOptionsQuery();
  const moveMutation = useMovePipelineStageMutation(filters);
  const loadMoreMutation = useLoadMoreColumnMutation(filters);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const requestStageTransition = (
    card: PipelineCardItem,
    targetStage: string,
  ) => {
    if (card.stage === targetStage) return;

    if (targetStage === "booked") {
      if (isAgent) {
        toast.error("Only owners and managers can mark a lead as Booked");
        return;
      }
      setPendingBookedCard(card);
      return;
    }

    if (targetStage === "lost") {
      setPendingLostCard(card);
      return;
    }

    void moveMutation.mutateAsync({
      leadId: card.id,
      stage: targetStage,
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    const card = event.active.data.current?.card as PipelineCardItem | undefined;
    if (card) setActiveCard(card);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveCard(null);
    const card = event.active.data.current?.card as PipelineCardItem | undefined;
    const overStage = event.over?.id ? String(event.over.id) : null;
    if (!card || !overStage || card.stage === overStage) return;
    requestStageTransition(card, overStage);
  };

  const columns = boardQuery.data?.columns ?? [];
  const totalLeadsOnBoard = columns.reduce((sum, c) => sum + c.totalCount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Pipeline
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAgent
              ? "Your assigned pipeline stages. Drag cards or use the card menu to move stages."
              : "8-stage Kanban pipeline across all projects and advisors."}
          </p>
        </div>

        <Link
          href="/leads"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted"
        >
          <Table2 className="h-4 w-4" />
          Table view
        </Link>
      </div>

      <NewLeadsBanner queryKeysToInvalidate={[pipelineKeys.all]} />

      <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-7">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search pipeline"
            placeholder="Search name, phone, locality..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-8"
          />
        </div>

        {!isAgent && (
          <NativeSelect
            aria-label="Filter pipeline by advisor"
            value={filters.ownerId ?? ""}
            onChange={(e) =>
              setFilters((p) => ({ ...p, ownerId: e.target.value || undefined }))
            }
          >
            <option value="">All advisors</option>
            {(optionsQuery.data?.owners ?? [])
              .filter((o) => o.role !== "marketing")
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
          </NativeSelect>
        )}

        <NativeSelect
          aria-label="Filter pipeline by source"
          value={filters.source ?? ""}
          onChange={(e) =>
            setFilters((p) => ({ ...p, source: e.target.value || undefined }))
          }
        >
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter pipeline by project"
          value={filters.projectId ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              projectId: e.target.value || undefined,
            }))
          }
        >
          <option value="">All projects</option>
          {(optionsQuery.data?.projects ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter pipeline by campaign"
          value={filters.campaignId ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              campaignId: e.target.value || undefined,
            }))
          }
        >
          <option value="">All campaigns</option>
          {(optionsQuery.data?.campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>

        <div className="flex gap-1.5">
          <NativeSelect
            aria-label="Filter pipeline by tag"
            value={filters.tag ?? ""}
            onChange={(e) =>
              setFilters((p) => ({
                ...p,
                tag: e.target.value || undefined,
              }))
            }
          >
            <option value="">All tags</option>
            {(optionsQuery.data?.tags ?? []).map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </NativeSelect>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Reset pipeline filters"
            onClick={() => {
              setSearchInput("");
              setFilters({});
            }}
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {boardQuery.isLoading ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-96 w-72 shrink-0 rounded-lg" />
          ))}
        </div>
      ) : boardQuery.isError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
          <div className="font-medium text-destructive">
            Failed to load pipeline
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => void boardQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : totalLeadsOnBoard === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
          <div className="font-medium text-foreground">
            No leads match these pipeline filters
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => {
              setSearchInput("");
              setFilters({});
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3 overflow-x-auto pb-4">
            {columns.map((col) => (
              <PipelineColumn
                key={col.stage}
                column={col}
                isAgent={isAgent}
                loadingMore={loadMoreMutation.isPending}
                onLoadMore={(stage, offset) =>
                  void loadMoreMutation.mutateAsync({ stage, offset })
                }
                onOpenLead={(id) => setDrawerLeadId(id)}
                onRequestStageMove={requestStageTransition}
              />
            ))}
          </div>

          <DragOverlay>
            {activeCard ? (
              <PipelineCard
                card={activeCard}
                isAgent={isAgent}
                isOverlay
                onOpenLead={() => {}}
                onRequestStageMove={() => {}}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <LeadDetailDrawer
        leadId={drawerLeadId}
        onClose={() => setDrawerLeadId(null)}
        options={optionsQuery.data}
        isAgent={isAgent}
      />

      <LostReasonDialog
        card={pendingLostCard}
        onClose={() => setPendingLostCard(null)}
        submitting={moveMutation.isPending}
        onConfirm={(reason, note) => {
          const target = pendingLostCard;
          if (!target) return;
          setPendingLostCard(null);
          void moveMutation.mutateAsync({
            leadId: target.id,
            stage: "lost",
            lostReason: reason,
            ...(note ? { lostNote: note } : {}),
          });
        }}
      />

      <BookingWizardDialog
        open={Boolean(pendingBookedCard)}
        onClose={() => setPendingBookedCard(null)}
        userRole={userRole}
        leadPreset={
          pendingBookedCard
            ? {
                leadId: pendingBookedCard.id,
                leadName: pendingBookedCard.fullName ?? "Lead",
                projectId: pendingBookedCard.projectId,
              }
            : null
        }
        onBooked={() => {
          setPendingBookedCard(null);
          void boardQuery.refetch();
        }}
      />
    </div>
  );
}
