"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type AdSpendPreviewResponse,
} from "@/lib/api-client";

export const campaignKeys = {
  all: ["campaigns"] as const,
  list: () => ["campaigns", "list"] as const,
  detail: (id: string) => ["campaigns", "detail", id] as const,
  performance: (params: { dateFrom?: string; dateTo?: string; campaignId?: string }) =>
    ["campaigns", "performance", params] as const,
};

export function useCampaignsListQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: campaignKeys.list(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/campaigns");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load campaigns"));
      }
      return data;
    },
  });
}

export function useCampaignDetailQuery(campaignId: string) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: campaignKeys.detail(campaignId),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/campaigns/{campaignId}", {
        params: { path: { campaignId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load campaign detail"));
      }
      return data;
    },
    enabled: Boolean(campaignId),
  });
}

export function useCampaignPerformanceQuery(params: {
  dateFrom?: string;
  dateTo?: string;
  campaignId?: string;
}) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: campaignKeys.performance(params),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/campaigns/performance", {
        params: {
          query: {
            ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
            ...(params.dateTo ? { dateTo: params.dateTo } : {}),
            ...(params.campaignId ? { campaignId: params.campaignId } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load performance metrics"));
      }
      return data;
    },
  });
}

export function useCreateCampaignMutation() {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      utmKey: string;
      channel:
        | "meta"
        | "linkedin"
        | "google"
        | "offline"
        | "event"
        | "landing_page"
        | "whatsapp"
        | "referral";
      objective: string;
      budgetInr: number;
      targetLocalities: string[];
      projectId?: string | null;
      externalId?: string | null;
      status?: "active" | "paused" | "completed";
    }) => {
      const { data, error } = await api.POST("/api/campaigns", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create campaign"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: campaignKeys.all });
    },
  });
}

export function useCreateCreativeMutation(campaignId: string) {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      format: "image" | "video" | "carousel" | "text";
      headline: string;
      language: "en" | "kn" | "hi";
      externalId?: string | null;
    }) => {
      const { data, error } = await api.POST(
        "/api/campaigns/{campaignId}/creatives",
        { params: { path: { campaignId } }, body },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create creative"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: campaignKeys.all });
    },
  });
}

export function usePreviewAdSpendCsvMutation() {
  return useMutation({
    mutationFn: async (file: File): Promise<AdSpendPreviewResponse> => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/campaigns/ad-spend/import/preview", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const json = (await res.json()) as AdSpendPreviewResponse & {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(json.error?.message ?? "Failed to preview ad spend CSV");
      }
      return json;
    },
  });
}

export function useConfirmAdSpendCsvMutation() {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      filename?: string;
      rows: AdSpendPreviewResponse["validRows"];
    }) => {
      const { data, error } = await api.POST(
        "/api/campaigns/ad-spend/import/confirm",
        { body },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to confirm ad spend CSV"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: campaignKeys.all });
    },
  });
}

export function useSyncMockAdSpendMutation() {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/campaigns/ad-spend/sync-mock");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to sync simulated spend"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: campaignKeys.all });
    },
  });
}
