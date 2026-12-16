"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type CreateVisitBody,
  type CreateVisitFeedbackBody,
  type UpdateVisitOutcomeBody,
} from "@/lib/api-client";

export const visitsKeys = {
  all: ["visits"] as const,
  list: (filters: Record<string, string | undefined>) =>
    ["visits", "list", filters] as const,
  lead: (leadId: string) => ["visits", "lead", leadId] as const,
};

export function useVisitsList(filters: {
  from?: string;
  to?: string;
  projectId?: string;
  outcome?: string;
}) {
  return useQuery({
    queryKey: visitsKeys.list(filters),
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/visits", {
        params: {
          query: {
            from: filters.from || undefined,
            to: filters.to || undefined,
            projectId: filters.projectId || undefined,
            outcome:
              (filters.outcome as
                | "scheduled"
                | "attended"
                | "no_show"
                | "rescheduled"
                | "cancelled"
                | undefined) || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load site visits"));
      }
      return data;
    },
  });
}

export function useLeadVisits(leadId: string) {
  return useQuery({
    queryKey: visitsKeys.lead(leadId),
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/visits/lead/{leadId}", {
        params: { path: { leadId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load lead visits"));
      }
      return data;
    },
    enabled: Boolean(leadId),
  });
}

export function useCreateVisitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateVisitBody) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/visits", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to schedule site visit"));
      }
      return data;
    },
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: visitsKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads", "detail", data.leadId] });
      void qc.invalidateQueries({ queryKey: ["leads", "list"] });
    },
  });
}

export function useUpdateVisitOutcomeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: UpdateVisitOutcomeBody;
    }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.PATCH("/api/visits/{id}/outcome", {
        params: { path: { id } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update visit outcome"));
      }
      return data;
    },
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: visitsKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads", "detail", data.leadId] });
      void qc.invalidateQueries({ queryKey: ["leads", "list"] });
    },
  });
}

export function useCreateVisitFeedbackMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: CreateVisitFeedbackBody;
    }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/visits/{id}/feedback", {
        params: { path: { id } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to submit feedback"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: visitsKeys.all });
    },
  });
}
