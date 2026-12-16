"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
} from "@/lib/api-client";
import { useIsTabVisible } from "@/features/inbox/queries";

export const notificationKeys = {
  all: ["notifications"] as const,
  config: () => ["system", "config"] as const,
};

export function useRuntimeConfigQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: notificationKeys.config(),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/config");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to load config"));
      }
      return data;
    },
  });
}

export function useNotificationsQuery() {
  const api = createBrowserApiClient();
  const isVisible = useIsTabVisible();
  return useQuery({
    queryKey: notificationKeys.all,
    refetchInterval: isVisible ? 8_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/notifications");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load notifications"),
        );
      }
      return data;
    },
  });
}

export function useMarkNotificationReadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notificationId: string) => {
      const { data, error } = await api.POST("/api/notifications/{id}/read", {
        params: { path: { id: notificationId } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to mark notification read"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useMarkAllNotificationsReadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/notifications/read-all");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to mark all read"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

/**
 * In DEMO_MODE, triggers a throttled scheduler tick every 12 seconds when the
 * tab is active so SLA alerts, due jobs, and hold expiries stay responsive.
 */
export function useDemoSchedulerPoller(enabled: boolean) {
  const isVisible = useIsTabVisible();
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled || !isVisible) return;
    let cancelled = false;
    const api = createBrowserApiClient();

    const runPoll = async () => {
      try {
        const { data } = await api.POST("/api/automations/tick", {
          body: { mode: "demo_poll" },
        });
        if (
          !cancelled &&
          data &&
          !data.skippedByThrottle &&
          (data.slaBreachesAlerted > 0 ||
            data.holdsReleased > 0 ||
            data.dueJobsProcessed > 0 ||
            data.overdueTasksAlerted > 0)
        ) {
          void qc.invalidateQueries({ queryKey: notificationKeys.all });
          void qc.invalidateQueries({ queryKey: ["automations"] });
          void qc.invalidateQueries({ queryKey: ["leads"] });
        }
      } catch {
        // Non-blocking background poll
      }
    };

    const timer = window.setInterval(() => {
      void runPoll();
    }, 12_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled, isVisible, qc]);
}
