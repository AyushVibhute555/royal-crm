"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type BulkLeadsBody,
  type CreateLeadBody,
  type MergeLeadBody,
  type UpdateLeadBody,
} from "@/lib/api-client";

export interface LeadsFilterState {
  page: number;
  pageSize: number;
  q?: string;
  stage?: string;
  source?: string;
  campaignId?: string;
  projectId?: string;
  ownerId?: string;
  locality?: string;
  tag?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: "createdAt" | "lastActivityAt" | "score" | "fullName" | "stage";
  sortDir: "asc" | "desc";
}

export const leadsKeys = {
  all: ["leads"] as const,
  list: (filters: LeadsFilterState) => ["leads", "list", filters] as const,
  options: () => ["leads", "options"] as const,
  views: () => ["leads", "views"] as const,
  detail: (id: string) => ["leads", "detail", id] as const,
  duplicates: (id: string) => ["leads", "duplicates", id] as const,
};

export function useLeadsListQuery(filters: LeadsFilterState) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: leadsKeys.list(filters),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/leads", {
        params: {
          query: {
            page: filters.page,
            pageSize: filters.pageSize,
            sortBy: filters.sortBy,
            sortDir: filters.sortDir,
            ...(filters.q ? { q: filters.q } : {}),
            ...(filters.stage ? { stage: filters.stage as never } : {}),
            ...(filters.source ? { source: filters.source as never } : {}),
            ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
            ...(filters.projectId ? { projectId: filters.projectId } : {}),
            ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
            ...(filters.locality ? { locality: filters.locality } : {}),
            ...(filters.tag ? { tag: filters.tag } : {}),
            ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
            ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load leads"));
      }
      return data;
    },
  });
}

export function useLeadOptionsQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: leadsKeys.options(),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/leads/options");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load options"));
      }
      return data;
    },
  });
}

export function useSavedViewsQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: leadsKeys.views(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/leads/views");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load views"));
      }
      return data.items;
    },
  });
}

export function useLeadDetailQuery(leadId: string | null) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: leadsKeys.detail(leadId ?? "none"),
    enabled: Boolean(leadId),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/leads/{id}", {
        params: { path: { id: leadId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load lead"));
      }
      return data;
    },
  });
}

export function useLeadDuplicatesQuery(leadId: string | null, enabled: boolean) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: leadsKeys.duplicates(leadId ?? "none"),
    enabled: Boolean(leadId) && enabled,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/leads/{id}/duplicates", {
        params: { path: { id: leadId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to check duplicates"));
      }
      return data.items;
    },
  });
}

export function useCreateLeadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateLeadBody) => {
      const { data, error } = await api.POST("/api/leads", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create lead"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useUpdateLeadMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateLeadBody) => {
      const { data, error } = await api.PATCH("/api/leads/{id}", {
        params: { path: { id: leadId } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update lead"));
      }
      return data;
    },
    onSuccess: (updated) => {
      qc.setQueryData(leadsKeys.detail(leadId), updated);
      void qc.invalidateQueries({ queryKey: ["leads", "list"] });
    },
  });
}

export function useBulkLeadsMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: BulkLeadsBody) => {
      const { data, error } = await api.POST("/api/leads/bulk", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Bulk update failed"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useRevealContactMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reason?: string) => {
      const { data, error } = await api.POST("/api/leads/{id}/reveal", {
        params: { path: { id: leadId } },
        body: { reason: reason || "Advisor opened contact on CRM" },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to reveal contact"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
  });
}

export function useAddNoteMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const { data, error } = await api.POST("/api/leads/{id}/notes", {
        params: { path: { id: leadId } },
        body: { body },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to save note"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
  });
}

export function useCreateTaskMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      title: string;
      description?: string | null;
      taskType: "call" | "whatsapp_followup" | "site_visit_prep" | "document_collection" | "other";
      dueAt: string;
    }) => {
      const { data, error } = await api.POST("/api/leads/{id}/tasks", {
        params: { path: { id: leadId } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create task"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
  });
}

export function useUpdateTaskMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      taskId: string;
      status?: "open" | "completed" | "cancelled";
      title?: string;
    }) => {
      const { data, error } = await api.PATCH("/api/leads/{id}/tasks/{taskId}", {
        params: { path: { id: leadId, taskId: params.taskId } },
        body: {
          ...(params.status ? { status: params.status } : {}),
          ...(params.title ? { title: params.title } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update task"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
  });
}

export function useDeleteTaskMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (taskId: string) => {
      const { data, error } = await api.DELETE("/api/leads/{id}/tasks/{taskId}", {
        params: { path: { id: leadId, taskId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to delete task"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.detail(leadId) });
    },
  });
}

export function useMergeLeadMutation(leadId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: MergeLeadBody) => {
      const { data, error } = await api.POST("/api/leads/{id}/merge", {
        params: { path: { id: leadId } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to merge leads"));
      }
      return data;
    },
    onSuccess: (merged) => {
      qc.setQueryData(leadsKeys.detail(leadId), merged);
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useCreateSavedViewMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      isShared?: boolean;
      filtersJson: Record<string, unknown>;
      columnsJson: string[];
      sortJson: { sortBy: string; sortDir: "asc" | "desc" };
    }) => {
      const { data, error } = await api.POST("/api/leads/views", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to save view"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.views() });
    },
  });
}

export function useDeleteSavedViewMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (viewId: string) => {
      const { data, error } = await api.DELETE("/api/leads/views/{viewId}", {
        params: { path: { viewId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to delete view"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: leadsKeys.views() });
    },
  });
}
