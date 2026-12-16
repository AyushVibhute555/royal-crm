"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
} from "@/lib/api-client";

export const integrationKeys = {
  all: ["integrations"] as const,
  status: () => ["integrations", "status"] as const,
  events: (filters: {
    provider?: "meta_leads" | "linkedin_leads" | "whatsapp_cloud";
    status?: "received" | "processed" | "duplicate" | "failed";
    dateFrom?: string;
    dateTo?: string;
    page?: number;
  }) => ["integrations", "events", filters] as const,
  capi: () => ["integrations", "capi"] as const,
};

export function useIntegrationsStatusQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: integrationKeys.status(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/integrations/status");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load integrations status"),
        );
      }
      return data;
    },
  });
}

export function useIntegrationEventsQuery(filters: {
  provider?: "meta_leads" | "linkedin_leads" | "whatsapp_cloud";
  status?: "received" | "processed" | "duplicate" | "failed";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
}) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: integrationKeys.events(filters),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/integrations/events", {
        params: {
          query: {
            ...(filters.provider ? { provider: filters.provider } : {}),
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
            ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
            page: filters.page ?? 1,
            pageSize: 25,
          },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load webhook event log"),
        );
      }
      return data;
    },
  });
}

export function useCapiOverviewQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: integrationKeys.capi(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/integrations/capi");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load Conversions API log"),
        );
      }
      return data;
    },
  });
}

export function useRevealVerifyTokenMutation() {
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (
      provider: "meta_leads" | "whatsapp_cloud" = "meta_leads",
    ) => {
      const path =
        provider === "whatsapp_cloud"
          ? "/api/integrations/whatsapp-verify-token/reveal"
          : "/api/integrations/meta-verify-token/reveal";
      const { data, error } = await api.POST(path);
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to reveal verify token"),
        );
      }
      return data;
    },
  });
}

export function useReplayIntegrationEventMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (eventId: string) => {
      const { data, error } = await api.POST(
        "/api/integrations/events/{id}/replay",
        {
          params: { path: { id: eventId } },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to replay webhook event"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useUpdateCapiMappingMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      mapping: Record<string, string>,
    ) => {
      const { data, error } = await api.PUT("/api/integrations/capi/mapping", {
        body: { mapping },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to update CAPI stage mapping"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.capi() });
    },
  });
}

export function useUpdateRetentionMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (days: number) => {
      const { data, error } = await api.PUT("/api/integrations/retention", {
        body: { days },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to update retention days"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
    },
  });
}

export function useSimulateMetaLeadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      campaignId?: string;
      creativeId?: string;
      formName?: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/integrations/simulate/meta-lead",
        { body },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Meta lead simulation failed"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useSimulateLinkedinLeadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { campaignId?: string; formName?: string }) => {
      const { data, error } = await api.POST(
        "/api/integrations/simulate/linkedin-lead",
        { body },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "LinkedIn lead simulation failed"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useSimulateBatchMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (count: number) => {
      const { data, error } = await api.POST(
        "/api/integrations/simulate/batch",
        { body: { count } },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Batch simulation failed"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useSimulateWhatsappWebhookMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      scenario: "phone_inbound" | "bsuid_inbound" | "status_read";
      messageText?: string;
      targetWamid?: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/integrations/simulate/whatsapp-webhook",
        { body },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(
            error,
            "WhatsApp webhook simulation failed",
          ),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["inbox"] });
    },
  });
}

export function useTestConnectionMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      provider: "meta_leads" | "linkedin_leads" | "whatsapp_cloud",
    ) => {
      const { data, error } = await api.POST(
        "/api/integrations/test-connection",
        { body: { provider } },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Test connection failed"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: integrationKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["inbox"] });
    },
  });
}
