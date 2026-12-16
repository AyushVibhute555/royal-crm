"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
} from "@/lib/api-client";

export const inboxKeys = {
  all: ["inbox"] as const,
  unread: () => ["inbox", "unread"] as const,
  conversations: (filters: Record<string, unknown>) =>
    ["inbox", "conversations", filters] as const,
  detail: (conversationId: string) =>
    ["inbox", "detail", conversationId] as const,
  leadThread: (leadId: string) => ["inbox", "lead-thread", leadId] as const,
  templates: () => ["inbox", "templates"] as const,
  savedReplies: () => ["inbox", "saved-replies"] as const,
};

export function useIsTabVisible(): boolean {
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );

  useEffect(() => {
    const onVisibilityChange = () => {
      setVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return visible;
}

export function useInboxUnreadCountQuery(enabled: boolean) {
  const api = createBrowserApiClient();
  const isVisible = useIsTabVisible();
  return useQuery({
    queryKey: inboxKeys.unread(),
    enabled,
    refetchInterval: enabled && isVisible ? 10_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inbox/unread-count");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to fetch inbox unread count"),
        );
      }
      return data;
    },
  });
}

export function useInboxConversationsQuery(filters: {
  scope: "all" | "unassigned" | "mine" | "needs_reply" | "unread";
  channel?: "whatsapp" | "instagram" | "messenger";
  status?: "open" | "closed";
  q?: string;
  cursor?: string;
  limit?: number;
}) {
  const api = createBrowserApiClient();
  const isVisible = useIsTabVisible();
  return useQuery({
    queryKey: inboxKeys.conversations(filters),
    refetchInterval: isVisible ? 10_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inbox/conversations", {
        params: {
          query: {
            scope: filters.scope,
            ...(filters.channel ? { channel: filters.channel } : {}),
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.q ? { q: filters.q } : {}),
            ...(filters.cursor ? { cursor: filters.cursor } : {}),
            limit: filters.limit ?? 25,
          },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load conversations"),
        );
      }
      return data;
    },
  });
}

export function useInboxConversationDetailQuery(
  conversationId: string | null,
  cursor?: string,
) {
  const api = createBrowserApiClient();
  const isVisible = useIsTabVisible();
  return useQuery({
    queryKey: [...inboxKeys.detail(conversationId ?? "none"), cursor ?? "latest"],
    enabled: Boolean(conversationId),
    refetchInterval: conversationId && isVisible ? 4_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inbox/conversations/{id}", {
        params: {
          path: { id: conversationId! },
          query: {
            ...(cursor ? { cursor } : {}),
            limit: 60,
          },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load conversation thread"),
        );
      }
      return data;
    },
  });
}

export function useLeadConversationQuery(leadId: string | null) {
  const api = createBrowserApiClient();
  const isVisible = useIsTabVisible();
  return useQuery({
    queryKey: inboxKeys.leadThread(leadId ?? "none"),
    enabled: Boolean(leadId),
    refetchInterval: leadId && isVisible ? 4_000 : false,
    queryFn: async () => {
      const { data, error } = await api.GET(
        "/api/inbox/leads/{leadId}/conversation",
        {
          params: {
            path: { leadId: leadId! },
            query: { limit: 60 },
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load buyer conversation"),
        );
      }
      return data;
    },
  });
}

export function useInboxTemplatesQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: inboxKeys.templates(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inbox/templates");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load message templates"),
        );
      }
      return data;
    },
  });
}

export function useSavedRepliesQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: inboxKeys.savedReplies(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/inbox/saved-replies");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load saved replies"),
        );
      }
      return data;
    },
  });
}

export function useSendTextMessageMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      body: string;
      clientMessageId: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/messages/text",
        {
          params: { path: { id: params.conversationId } },
          body: { body: params.body, clientMessageId: params.clientMessageId },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to send message"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useSendTemplateMessageMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      templateId: string;
      variables: Record<string, string>;
      clientMessageId: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/messages/template",
        {
          params: { path: { id: params.conversationId } },
          body: {
            templateId: params.templateId,
            variables: params.variables,
            clientMessageId: params.clientMessageId,
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to send template message"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useAddInternalNoteMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { conversationId: string; body: string }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/notes",
        {
          params: { path: { id: params.conversationId } },
          body: { body: params.body },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to add note"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useAssignConversationMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      assignedUserId: string | null;
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/assign",
        {
          params: { path: { id: params.conversationId } },
          body: { assignedUserId: params.assignedUserId },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to assign conversation"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useUpdateConversationStatusMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      status: "open" | "closed";
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/status",
        {
          params: { path: { id: params.conversationId } },
          body: { status: params.status },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to update conversation status"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useMarkConversationReadMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/read",
        {
          params: { path: { id: conversationId } },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to mark read"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.unread() });
      void qc.invalidateQueries({ queryKey: ["inbox", "conversations"] });
    },
  });
}

export function useQuickTaskFromInboxMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      title: string;
      taskType: "call" | "whatsapp" | "visit_prep" | "document" | "follow_up";
      dueAt: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/tasks",
        {
          params: { path: { id: params.conversationId } },
          body: {
            title: params.title,
            taskType: params.taskType,
            dueAt: params.dueAt,
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create task"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useQuickStageFromInboxMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      stage:
        | "new"
        | "contacted"
        | "qualified"
        | "visit_scheduled"
        | "visited"
        | "negotiation"
        | "booked"
        | "lost";
      lostReason?: string;
      lostNote?: string;
    }) => {
      const { data, error } = await api.PATCH(
        "/api/inbox/conversations/{id}/stage",
        {
          params: { path: { id: params.conversationId } },
          body: {
            stage: params.stage,
            ...(params.lostReason ? { lostReason: params.lostReason } : {}),
            ...(params.lostNote ? { lostNote: params.lostNote } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update stage"));
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useSimulateCustomerReplyMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      conversationId: string;
      language: "en" | "kn" | "hi" | "hinglish";
      body?: string;
    }) => {
      const { data, error } = await api.POST(
        "/api/inbox/conversations/{id}/simulate-reply",
        {
          params: { path: { id: params.conversationId } },
          body: {
            language: params.language,
            ...(params.body ? { body: params.body } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to simulate customer reply"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
    },
  });
}

export function useCreateSavedReplyMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      title: string;
      body: string;
      isShared: boolean;
    }) => {
      const { data, error } = await api.POST("/api/inbox/saved-replies", {
        body: params,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to create saved reply"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.savedReplies() });
    },
  });
}

export function useShareBrochureOnWhatsappMutation() {
  const api = createBrowserApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      leadId: string;
      projectId?: string;
      plotLabel?: string;
      language?: "en" | "kn";
    }) => {
      const clientMessageId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `brochure-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const { data, error } = await api.POST("/api/inbox/share-brochure", {
        body: {
          ...params,
          clientMessageId,
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Could not send brochure on WhatsApp"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: inboxKeys.all });
      void qc.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}
