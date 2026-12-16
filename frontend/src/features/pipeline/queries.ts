"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type PipelineResponse,
} from "@/lib/api-client";
import { leadsKeys } from "../leads/queries";

export interface PipelineFilterState {
  q?: string;
  source?: string;
  campaignId?: string;
  projectId?: string;
  ownerId?: string;
  tag?: string;
}

export const pipelineKeys = {
  all: ["pipeline"] as const,
  board: (filters: PipelineFilterState) => ["pipeline", "board", filters] as const,
};

export function usePipelineBoardQuery(filters: PipelineFilterState) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: pipelineKeys.board(filters),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/pipeline", {
        params: {
          query: {
            limit: 50,
            offset: 0,
            ...(filters.q ? { q: filters.q } : {}),
            ...(filters.source ? { source: filters.source as never } : {}),
            ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
            ...(filters.projectId ? { projectId: filters.projectId } : {}),
            ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
            ...(filters.tag ? { tag: filters.tag } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load pipeline board"),
        );
      }
      return data;
    },
  });
}

export function useLoadMoreColumnMutation(filters: PipelineFilterState) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: { stage: string; offset: number }) => {
      const { data, error } = await api.GET("/api/pipeline", {
        params: {
          query: {
            stage: params.stage as never,
            offset: params.offset,
            limit: 50,
            ...(filters.q ? { q: filters.q } : {}),
            ...(filters.source ? { source: filters.source as never } : {}),
            ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
            ...(filters.projectId ? { projectId: filters.projectId } : {}),
            ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
            ...(filters.tag ? { tag: filters.tag } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load more"));
      }
      return data.columns[0];
    },
    onSuccess: (nextCol) => {
      if (!nextCol) return;
      qc.setQueryData<PipelineResponse>(
        pipelineKeys.board(filters),
        (current) => {
          if (!current) return current;
          return {
            ...current,
            columns: current.columns.map((col) => {
              if (col.stage !== nextCol.stage) return col;
              const seen = new Set(col.items.map((i) => i.id));
              const appended = nextCol.items.filter((i) => !seen.has(i.id));
              return {
                ...col,
                items: [...col.items, ...appended],
                hasMore: nextCol.hasMore,
                totalCount: nextCol.totalCount,
                totalValueInr: nextCol.totalValueInr,
              };
            }),
          };
        },
      );
    },
  });
}

export function useMovePipelineStageMutation(filters: PipelineFilterState) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      leadId: string;
      stage: string;
      lostReason?: string;
      lostNote?: string;
    }) => {
      const { data, error } = await api.PATCH("/api/leads/{id}", {
        params: { path: { id: params.leadId } },
        body: {
          stage: params.stage as never,
          ...(params.lostReason ? { lostReason: params.lostReason } : {}),
          ...(params.lostNote ? { lostNote: params.lostNote } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not move stage"));
      }
      return data;
    },
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: pipelineKeys.board(filters) });
      const previous = qc.getQueryData<PipelineResponse>(
        pipelineKeys.board(filters),
      );
      if (!previous) return { previous };

      let movingCard: PipelineResponse["columns"][number]["items"][number] | null =
        null;
      for (const col of previous.columns) {
        const hit = col.items.find((c) => c.id === vars.leadId);
        if (hit) {
          movingCard = hit;
          break;
        }
      }
      if (!movingCard || movingCard.stage === vars.stage) {
        return { previous };
      }

      const cardVal = movingCard.budgetMaxInr ?? movingCard.budgetMinInr ?? 0;
      const updatedCard = {
        ...movingCard,
        stage: vars.stage,
        bookingDetailsPending: vars.stage === "booked",
        lostReason: vars.stage === "lost" ? (vars.lostReason ?? null) : null,
        slaWarning: false,
      };

      const nextColumns = previous.columns.map((col) => {
        if (col.stage === movingCard!.stage) {
          return {
            ...col,
            totalCount: Math.max(0, col.totalCount - 1),
            totalValueInr: Math.max(0, col.totalValueInr - cardVal),
            items: col.items.filter((c) => c.id !== vars.leadId),
          };
        }
        if (col.stage === vars.stage) {
          return {
            ...col,
            totalCount: col.totalCount + 1,
            totalValueInr: col.totalValueInr + cardVal,
            items: [updatedCard, ...col.items],
          };
        }
        return col;
      });

      qc.setQueryData<PipelineResponse>(pipelineKeys.board(filters), {
        ...previous,
        columns: nextColumns,
      });

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        qc.setQueryData(pipelineKeys.board(filters), ctx.previous);
      }
      toast.error(err instanceof Error ? err.message : "Failed to move lead");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: pipelineKeys.all });
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}
