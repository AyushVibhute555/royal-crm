"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type CreateEventBody,
} from "@/lib/api-client";

export const eventsKeys = {
  all: ["events"] as const,
  list: () => ["events", "list"] as const,
  detail: (id: string) => ["events", "detail", id] as const,
};

export function useEventsList() {
  return useQuery({
    queryKey: eventsKeys.list(),
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/events");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load events"));
      }
      return data;
    },
  });
}

export function useEventDetail(eventId: string) {
  return useQuery({
    queryKey: eventsKeys.detail(eventId),
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/events/{id}", {
        params: { path: { id: eventId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load event detail"));
      }
      return data;
    },
    enabled: Boolean(eventId),
  });
}

export function useCreateEventMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateEventBody) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/events", { body });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create event"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: eventsKeys.all });
      void qc.invalidateQueries({ queryKey: ["landing-pages"] });
    },
  });
}

export function useRegisterAttendeeMutation(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { attendeeName: string; phone: string }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/events/{id}/registrations", {
        params: { path: { id: eventId } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to register attendee"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: eventsKeys.detail(eventId) });
      void qc.invalidateQueries({ queryKey: eventsKeys.list() });
    },
  });
}

export function useStaffCheckInMutation(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { registrationId?: string; qrToken?: string }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/events/{id}/checkin", {
        params: { path: { id: eventId } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Check-in failed"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: eventsKeys.detail(eventId) });
      void qc.invalidateQueries({ queryKey: eventsKeys.list() });
    },
  });
}
