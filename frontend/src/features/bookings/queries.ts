"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type BookingDetailResponse,
  type BookingSettingsResponse,
  type BookingsListResponse,
  type CancelBookingBody,
  type CostSheetBody,
  type CreateBookingBody,
  type LeadDocumentsListResponse,
  type RecordPaymentBody,
  type ReversePaymentBody,
} from "@/lib/api-client";

export interface BookingsListFilters {
  status?: "confirmed" | "cancelled";
  projectId?: string;
  leadId?: string;
  overdue?: "true" | "false";
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export const bookingsKeys = {
  all: ["bookings"] as const,
  list: (filters: BookingsListFilters) =>
    [...bookingsKeys.all, "list", filters] as const,
  detail: (bookingId: string) =>
    [...bookingsKeys.all, "detail", bookingId] as const,
  settings: () => [...bookingsKeys.all, "settings"] as const,
  leadDocs: (leadId: string) => ["documents", "lead", leadId] as const,
};

export function useBookingsListQuery(
  filters: BookingsListFilters,
  enabled = true,
) {
  return useQuery<BookingsListResponse>({
    queryKey: bookingsKeys.list(filters),
    enabled,
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/bookings", {
        params: { query: filters },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to load bookings"),
        );
      }
      return data;
    },
  });
}

export function useBookingDetailQuery(bookingId: string | null) {
  return useQuery<BookingDetailResponse>({
    queryKey: bookingsKeys.detail(bookingId ?? "none"),
    enabled: Boolean(bookingId),
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/bookings/{bookingId}", {
        params: { path: { bookingId: bookingId! } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to load booking detail"),
        );
      }
      return data;
    },
  });
}

export function useBookingSettingsQuery(enabled = true) {
  return useQuery<BookingSettingsResponse>({
    queryKey: bookingsKeys.settings(),
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/bookings/settings");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to load booking settings"),
        );
      }
      return data;
    },
  });
}

export function useLeadDocumentsQuery(leadId: string | null, enabled = true) {
  return useQuery<LeadDocumentsListResponse>({
    queryKey: bookingsKeys.leadDocs(leadId ?? "none"),
    enabled: Boolean(leadId) && enabled,
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/documents/leads/{leadId}", {
        params: { path: { leadId: leadId! } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to load documents history"),
        );
      }
      return data;
    },
  });
}

export function useCreateBookingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      body: CreateBookingBody;
      idempotencyKey?: string;
    }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST("/api/bookings", {
        body: input.body,
        headers: input.idempotencyKey
          ? { "idempotency-key": input.idempotencyKey }
          : undefined,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to create booking"),
        );
      }
      return data;
    },
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: bookingsKeys.all });
      void qc.invalidateQueries({ queryKey: ["inventory"] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["pipeline"] });
      void qc.invalidateQueries({
        queryKey: bookingsKeys.leadDocs(data.booking.leadId),
      });
    },
  });
}

export function useRecordPaymentMutation(bookingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: RecordPaymentBody) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST(
        "/api/bookings/{bookingId}/payments",
        {
          params: { path: { bookingId } },
          body,
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to record payment"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookingsKeys.all });
      void qc.invalidateQueries({ queryKey: bookingsKeys.detail(bookingId) });
    },
  });
}

export function useReversePaymentMutation(bookingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      paymentId: string;
      body: ReversePaymentBody;
    }) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST(
        "/api/bookings/{bookingId}/payments/{paymentId}/reverse",
        {
          params: { path: { bookingId, paymentId: input.paymentId } },
          body: input.body,
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to reverse payment"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookingsKeys.all });
      void qc.invalidateQueries({ queryKey: bookingsKeys.detail(bookingId) });
    },
  });
}

export function useCancelBookingMutation(bookingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CancelBookingBody) => {
      const api = createBrowserApiClient();
      const { data, error } = await api.POST(
        "/api/bookings/{bookingId}/cancel",
        {
          params: { path: { bookingId } },
          body,
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to cancel booking"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookingsKeys.all });
      void qc.invalidateQueries({ queryKey: bookingsKeys.detail(bookingId) });
      void qc.invalidateQueries({ queryKey: ["inventory"] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}

export async function fetchCostSheetPdfBlob(
  body: CostSheetBody,
  download = false,
): Promise<{ blob: Blob; filename: string }> {
  const query = download ? "?download=1" : "";
  const response = await fetch(`/api/documents/cost-sheet${query}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = "Failed to generate Cost Sheet PDF";
    try {
      const parsed = (await response.json()) as {
        error?: { message?: string };
      };
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      // ignore non-JSON parse errors
    }
    throw new Error(message);
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? "cost-sheet.pdf";
  const blob = await response.blob();
  return { blob, filename };
}
