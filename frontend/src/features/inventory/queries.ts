"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createBrowserApiClient, extractApiErrorMessage } from "@/lib/api-client";
import { leadsKeys } from "../leads/queries";

export interface InventoryBoardFilters {
  status?: "available" | "hold" | "booked" | "sold";
  facing?: string;
  minSqft?: number;
  maxSqft?: number;
  minPriceInr?: number;
  maxPriceInr?: number;
  q?: string;
}

export const inventoryKeys = {
  all: ["inventory"] as const,
  projects: () => ["inventory", "projects"] as const,
  projectBoard: (projectId: string, filters: InventoryBoardFilters) =>
    ["inventory", "project", projectId, filters] as const,
};

export function useProjectsListQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: inventoryKeys.projects(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inventory/projects");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load projects"));
      }
      return data;
    },
  });
}

export function useProjectDetailQuery(
  projectId: string,
  filters: InventoryBoardFilters,
  enabled = true,
) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: inventoryKeys.projectBoard(projectId, filters),
    enabled: Boolean(projectId) && enabled,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inventory/projects/{projectId}", {
        params: {
          path: { projectId },
          query: {
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.facing ? { facing: filters.facing } : {}),
            ...(filters.minSqft !== undefined ? { minSqft: filters.minSqft } : {}),
            ...(filters.maxSqft !== undefined ? { maxSqft: filters.maxSqft } : {}),
            ...(filters.minPriceInr !== undefined
              ? { minPriceInr: filters.minPriceInr }
              : {}),
            ...(filters.maxPriceInr !== undefined
              ? { maxPriceInr: filters.maxPriceInr }
              : {}),
            ...(filters.q ? { q: filters.q } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load inventory board"));
      }
      return data;
    },
  });
}

export function useCreateHoldMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      assetType: "plot" | "parcel";
      assetId: string;
      leadId: string;
    }) => {
      const { data, error } = await api.POST("/api/inventory/holds", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not place hold"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useReleaseHoldMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { holdId: string; reason?: string }) => {
      const { data, error } = await api.POST(
        "/api/inventory/holds/{holdId}/release",
        {
          params: { path: { holdId: params.holdId } },
          body: params.reason ? { reason: params.reason } : {},
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not release hold"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useExtendHoldMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { holdId: string; hours: number }) => {
      const { data, error } = await api.POST(
        "/api/inventory/holds/{holdId}/extend",
        {
          params: { path: { holdId: params.holdId } },
          body: { hours: params.hours },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not extend hold"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
    },
  });
}

export function useUpdateProjectReraMutation(projectId: string) {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      reraStatus: "registered" | "not_applicable";
      reraNumber?: string | null;
      reraDeclaration?: string | null;
    }) => {
      const { data, error } = await api.PATCH(
        "/api/inventory/projects/{projectId}/rera",
        {
          params: { path: { projectId } },
          body,
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not update RERA"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
    },
  });
}

export function useUpdatePlotPriceMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { plotId: string; pricePerSqft: number }) => {
      const { data, error } = await api.PATCH(
        "/api/inventory/plots/{plotId}/price",
        {
          params: { path: { plotId: params.plotId } },
          body: { pricePerSqft: params.pricePerSqft },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Could not update price"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
    },
  });
}
