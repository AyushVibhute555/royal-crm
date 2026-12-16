"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
} from "@/lib/api-client";
import type { paths } from "@/lib/api-types";

export const automationKeys = {
  all: ["automations"] as const,
  rules: () => ["automations", "rules"] as const,
  runs: (filters: Record<string, unknown>) => ["automations", "runs", filters] as const,
  jobs: () => ["automations", "jobs"] as const,
  sla: () => ["automations", "sla"] as const,
};

type CreateRuleBody =
  paths["/api/automations/rules"]["post"]["requestBody"]["content"]["application/json"];
type UpdateRuleBody =
  paths["/api/automations/rules/{id}"]["patch"]["requestBody"]["content"]["application/json"];

export function useAutomationRulesQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: automationKeys.rules(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/automations/rules");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load automation rules"),
        );
      }
      return data;
    },
  });
}

export function useCreateAutomationRuleMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateRuleBody) => {
      const { data, error } = await api.POST("/api/automations/rules", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create rule"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: automationKeys.all });
    },
  });
}

export function useUpdateAutomationRuleMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: UpdateRuleBody }) => {
      const { data, error } = await api.PATCH("/api/automations/rules/{id}", {
        params: { path: { id } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update rule"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: automationKeys.all });
    },
  });
}

export function useDeleteAutomationRuleMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.DELETE("/api/automations/rules/{id}", {
        params: { path: { id } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to delete rule"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: automationKeys.all });
    },
  });
}

export function useDryRunRuleMutation() {
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (params: {
      ruleId: string;
      leadId: string;
      sampleMessageBody?: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/automations/rules/{id}/dry-run",
        {
          params: { path: { id: params.ruleId } },
          body: {
            leadId: params.leadId,
            ...(params.sampleMessageBody
              ? { sampleMessageBody: params.sampleMessageBody }
              : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Dry-run failed"));
      }
      return data;
    },
  });
}

export function useAutomationRunsQuery(filters: {
  ruleId?: string;
  status?: "success" | "skipped" | "failed";
  trigger?:
    | "lead_created"
    | "stage_changed"
    | "message_received"
    | "no_activity_for"
    | "visit_in"
    | "hold_expiring"
    | "task_overdue";
  page?: number;
}) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: automationKeys.runs(filters),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/automations/runs", {
        params: {
          query: {
            ...(filters.ruleId ? { ruleId: filters.ruleId } : {}),
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.trigger ? { trigger: filters.trigger } : {}),
            page: filters.page ?? 1,
            pageSize: 25,
          },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load automation run log"),
        );
      }
      return data;
    },
  });
}

export function useScheduledJobsQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: automationKeys.jobs(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/automations/jobs");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load scheduled jobs"),
        );
      }
      return data;
    },
  });
}

export function useSlaSettingsQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: automationKeys.sla(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/automations/sla-settings");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load SLA settings"),
        );
      }
      return data;
    },
  });
}

export function useUpdateSlaSettingsMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      slaMinutes: number;
      workingHours: { start: string; end: string; days: number[] };
    }) => {
      const { data, error } = await api.PUT("/api/automations/sla-settings", {
        body,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to update SLA settings"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: automationKeys.sla() });
    },
  });
}

export function useRunManualTickMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/automations/tick", {
        body: { mode: "manual" },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Scheduler tick failed"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: automationKeys.all });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}
