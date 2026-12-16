"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  FileText,
  FlaskConical,
  Lock,
  PhoneCall,
  RefreshCw,
  Send,
  StickyNote,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  InboxDetailResponse,
  InboxMessageItem,
  InboxTemplateItem,
} from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  useAddInternalNoteMutation,
  useAssignConversationMutation,
  useMarkConversationReadMutation,
  useSavedRepliesQuery,
  useSendTemplateMessageMutation,
  useSendTextMessageMutation,
  useSimulateCustomerReplyMutation,
  useUpdateConversationStatusMutation,
} from "./queries";
import { TemplatePickerDialog } from "./template-picker-dialog";
import {
  formatWindowRemaining,
  groupMessagesByDay,
  parsePlainTextWithLinks,
} from "./utils";

interface OptimisticFailedMessage {
  clientMessageId: string;
  kind: "text" | "template";
  body: string;
  template?: InboxTemplateItem;
  variables?: Record<string, string>;
  errorMessage: string;
  status: "sending" | "failed";
}

function SafeMessageText({ text }: { text: string }) {
  const segments = useMemo(() => parsePlainTextWithLinks(text), [text]);
  return (
    <span className="whitespace-pre-wrap break-words">
      {segments.map((seg, idx) =>
        seg.type === "link" && seg.href ? (
          <a
            key={idx}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
          >
            {seg.value}
          </a>
        ) : (
          <span key={idx}>{seg.value}</span>
        ),
      )}
    </span>
  );
}

function DeliveryTicks({ status }: { status: InboxMessageItem["status"] }) {
  if (status === "read") {
    return <CheckCheck className="size-3.5 text-sky-400" aria-label="Read" />;
  }
  if (status === "delivered") {
    return <CheckCheck className="size-3.5 opacity-75" aria-label="Delivered" />;
  }
  if (status === "sent") {
    return <Check className="size-3.5 opacity-75" aria-label="Sent" />;
  }
  if (status === "failed") {
    return <AlertCircle className="size-3.5 text-destructive" aria-label="Failed" />;
  }
  return <Clock className="size-3 opacity-60" aria-label="Queued" />;
}

export function ConversationThreadPane({
  detail,
  dataUpdatedAt,
  isLoading,
  isError,
  errorMessage,
  userRole,
  composerRef,
  onBackMobile,
}: {
  detail: InboxDetailResponse | undefined;
  dataUpdatedAt?: number;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  userRole: string;
  composerRef?: React.RefObject<HTMLTextAreaElement | null>;
  onBackMobile?: () => void;
}) {
  const [composerMode, setComposerMode] = useState<"reply" | "note">("reply");
  const [draft, setDraft] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
  const [savedRepliesOpen, setSavedRepliesOpen] = useState(false);
  const [simLang, setSimLang] = useState<"en" | "kn" | "hi" | "hinglish">("en");
  const [pendingItems, setPendingItems] = useState<OptimisticFailedMessage[]>([]);
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeTextareaRef = composerRef ?? localTextareaRef;

  const sendTextMutation = useSendTextMessageMutation();
  const sendTemplateMutation = useSendTemplateMessageMutation();
  const noteMutation = useAddInternalNoteMutation();
  const assignMutation = useAssignConversationMutation();
  const statusMutation = useUpdateConversationStatusMutation();
  const markReadMutation = useMarkConversationReadMutation();
  const simulateMutation = useSimulateCustomerReplyMutation();
  const savedRepliesQuery = useSavedRepliesQuery();

  useEffect(() => {
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const conv = detail?.conversation;
  const unreadCount = conv?.unreadMessagesCount ?? 0;
  const convId = conv?.id;

  useEffect(() => {
    if (convId && unreadCount > 0 && !markReadMutation.isPending) {
      markReadMutation.mutate(convId);
    }
    // Intentionally trigger when switching to or receiving unread messages on active thread
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convId, unreadCount]);

  const serverNowRaw = detail?.serverNow;
  const serverNowParsed = serverNowRaw ? Date.parse(serverNowRaw) : Number.NaN;
  const serverOffsetMs =
    !Number.isNaN(serverNowParsed) && dataUpdatedAt
      ? serverNowParsed - dataUpdatedAt
      : 0;

  const windowCountdown = formatWindowRemaining(
    conv?.serviceWindow.expiresAt ?? null,
    serverOffsetMs,
    tickNowMs,
  );

  const dayGroups = useMemo(
    () => groupMessagesByDay(detail?.messages ?? [], serverNowRaw),
    [detail?.messages, serverNowRaw],
  );

  if (isLoading) {
    return (
      <div className="flex h-full flex-col gap-3 p-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="flex-1 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-destructive">
        <AlertCircle className="mr-2 size-4" />
        <span>{errorMessage ?? "Unable to load thread"}</span>
      </div>
    );
  }

  if (!detail || !conv) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Select a conversation to view messages and reply.
      </div>
    );
  }

  const canManageAssignment =
    userRole === "owner_admin" || userRole === "manager";
  const isReplyDisabledByWindow =
    composerMode === "reply" &&
    (!conv.serviceWindow.hasInbound || !windowCountdown.isOpen);

  const sendTextWithId = async (textBody: string, clientMessageId: string) => {
    setPendingItems((prev) => [
      ...prev.filter((p) => p.clientMessageId !== clientMessageId),
      {
        clientMessageId,
        kind: "text",
        body: textBody,
        errorMessage: "",
        status: "sending",
      },
    ]);
    try {
      await sendTextMutation.mutateAsync({
        conversationId: conv.id,
        body: textBody,
        clientMessageId,
      });
      setPendingItems((prev) =>
        prev.filter((p) => p.clientMessageId !== clientMessageId),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to send";
      setPendingItems((prev) =>
        prev.map((p) =>
          p.clientMessageId === clientMessageId
            ? { ...p, status: "failed", errorMessage: message }
            : p,
        ),
      );
      toast.error(message);
    }
  };

  const handleSubmitComposer = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;

    if (composerMode === "note") {
      try {
        await noteMutation.mutateAsync({
          conversationId: conv.id,
          body: trimmed,
        });
        setDraft("");
        toast.success("Internal note added (staff only)");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Note failed");
      }
      return;
    }

    if (isReplyDisabledByWindow) {
      setTemplateOpen(true);
      return;
    }

    const clientMessageId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    setDraft("");
    await sendTextWithId(trimmed, clientMessageId);
  };

  const handleSendTemplate = async (params: {
    template: InboxTemplateItem;
    variables: Record<string, string>;
    renderedPreview: string;
  }) => {
    const clientMessageId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    setPendingItems((prev) => [
      ...prev,
      {
        clientMessageId,
        kind: "template",
        body: params.renderedPreview,
        template: params.template,
        variables: params.variables,
        errorMessage: "",
        status: "sending",
      },
    ]);

    try {
      await sendTemplateMutation.mutateAsync({
        conversationId: conv.id,
        templateId: params.template.id,
        variables: params.variables,
        clientMessageId,
      });
      setPendingItems((prev) =>
        prev.filter((p) => p.clientMessageId !== clientMessageId),
      );
      toast.success("Simulated template dispatched");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Template send failed";
      setPendingItems((prev) =>
        prev.map((p) =>
          p.clientMessageId === clientMessageId
            ? { ...p, status: "failed", errorMessage: msg }
            : p,
        ),
      );
      toast.error(msg);
    }
  };

  const handleRetryPending = async (item: OptimisticFailedMessage) => {
    if (item.kind === "text") {
      await sendTextWithId(item.body, item.clientMessageId);
      return;
    }
    if (item.template && item.variables) {
      try {
        await sendTemplateMutation.mutateAsync({
          conversationId: conv.id,
          templateId: item.template.id,
          variables: item.variables,
          clientMessageId: item.clientMessageId,
        });
        setPendingItems((prev) =>
          prev.filter((p) => p.clientMessageId !== item.clientMessageId),
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Retry failed");
      }
    }
  };

  const handleSimulateReply = async () => {
    try {
      await simulateMutation.mutateAsync({
        conversationId: conv.id,
        language: simLang,
      });
      toast.success(
        `Simulated ${simLang.toUpperCase()} customer reply received`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Simulate reply failed");
    }
  };

  return (
    <div className="flex h-full flex-col bg-background" data-testid="inbox-thread-pane">
      {/* Thread Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {onBackMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 lg:hidden"
              onClick={onBackMobile}
              aria-label="Back to conversations"
            >
              <ArrowLeft className="size-4" />
            </Button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">
                {conv.contact.fullName}
              </span>
              <Badge variant="outline" className="text-[10px] capitalize">
                {conv.channel} ·{" "}
                {conv.adapterMode === "live" ? "Live" : "Simulated"}
              </Badge>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              {conv.contact.phone ? (
                <span>
                  {conv.contact.phone}
                  {conv.contact.email ? ` • ${conv.contact.email}` : ""}
                </span>
              ) : (
                <>
                  <Badge
                    variant="outline"
                    className="h-5 px-1.5 text-[10px]"
                    data-testid="bsuid-no-phone-badge"
                  >
                    Phone not shared (BSUID)
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-5 gap-1 px-2 text-[10px]"
                    disabled={sendTextMutation.isPending}
                    data-testid="request-phone-btn"
                    onClick={() => {
                      if (!conv.serviceWindow.hasInbound || !windowCountdown.isOpen) {
                        setTemplateOpen(true);
                        return;
                      }
                      const reqId =
                        typeof crypto !== "undefined" && "randomUUID" in crypto
                          ? crypto.randomUUID()
                          : `req-phone-${Date.now()}`;
                      void sendTextWithId(
                        "Thank you for contacting Royal Infra Realty. Could you please share your preferred phone number so our advisor can share the plot brochure and coordinate a call?",
                        reqId,
                      );
                    }}
                  >
                    <PhoneCall className="size-2.5" />
                    Request phone number
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canManageAssignment && (
            <select
              aria-label="Assign conversation"
              className="h-7 rounded border border-input bg-background px-2 text-xs"
              value={conv.assignedUserId ?? ""}
              disabled={assignMutation.isPending}
              onChange={(e) => {
                const nextId = e.target.value || null;
                void assignMutation
                  .mutateAsync({
                    conversationId: conv.id,
                    assignedUserId: nextId,
                  })
                  .then(() => toast.success("Assignee updated"))
                  .catch((err) =>
                    toast.error(
                      err instanceof Error ? err.message : "Assign failed",
                    ),
                  );
              }}
            >
              <option value="">Unassigned</option>
              {detail.assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          )}

          {detail.isDemoMode && userRole === "owner_admin" && (
            <div className="flex items-center gap-1 rounded border border-amber-300 bg-amber-50/70 px-1.5 py-0.5 dark:border-amber-800 dark:bg-amber-950/30">
              <select
                aria-label="Simulated reply language"
                className="h-6 bg-transparent text-[11px] font-medium"
                value={simLang}
                onChange={(e) =>
                  setSimLang(e.target.value as typeof simLang)
                }
              >
                <option value="en">EN</option>
                <option value="kn">KN</option>
                <option value="hi">HI</option>
                <option value="hinglish">Hinglish</option>
              </select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px] text-amber-900 dark:text-amber-200"
                disabled={simulateMutation.isPending}
                onClick={() => void handleSimulateReply()}
                data-testid="simulate-customer-reply-btn"
              >
                <FlaskConical className="mr-1 size-3" />
                Simulate reply (Simulated)
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={statusMutation.isPending}
            onClick={() => {
              const nextStatus = conv.status === "open" ? "closed" : "open";
              void statusMutation
                .mutateAsync({ conversationId: conv.id, status: nextStatus })
                .then(() =>
                  toast.success(
                    nextStatus === "closed"
                      ? "Conversation closed"
                      : "Conversation reopened",
                  ),
                );
            }}
          >
            {conv.status === "open" ? "Close" : "Reopen"}
          </Button>
        </div>
      </div>

      {/* 24-Hour Service Window Banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-xs",
          windowCountdown.isOpen
            ? "border-emerald-200 bg-emerald-50/60 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200"
            : "border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200",
        )}
        data-testid="service-window-banner"
      >
        <div className="flex items-center gap-2">
          {windowCountdown.isOpen ? (
            <Clock className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Lock className="size-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
          )}
          <span>
            {windowCountdown.isOpen ? (
              <>
                <strong>24h Service Window Open:</strong>{" "}
                <span className="font-mono" data-testid="window-countdown">
                  {windowCountdown.label}
                </span>
              </>
            ) : (
              <>
                <strong>
                  {conv.serviceWindow.hasInbound
                    ? "24-hour service window expired."
                    : "First outbound contact requires a template."}
                </strong>{" "}
                Free text is disabled until the customer replies.
              </>
            )}
          </span>
        </div>

        <Button
          type="button"
          size="sm"
          variant={windowCountdown.isOpen ? "outline" : "default"}
          className="h-7 px-2.5 text-xs"
          onClick={() => setTemplateOpen(true)}
          data-testid="open-template-picker-btn"
        >
          <FileText className="mr-1.5 size-3.5" />
          Choose Template
        </Button>
      </div>

      {/* Messages Timeline */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {dayGroups.length === 0 && pendingItems.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            No messages in this thread yet. Start with an approved template.
          </div>
        ) : (
          dayGroups.map((group) => (
            <div key={group.dayKey} className="space-y-2.5">
              <div className="flex justify-center">
                <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {group.dayLabel}
                </span>
              </div>

              {group.items.map((msg) => {
                if (msg.kind === "internal_note" || msg.direction === "internal_note") {
                  return (
                    <div
                      key={msg.id}
                      className="mx-auto max-w-xl rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                      data-testid={`message-note-${msg.id}`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        <span className="flex items-center gap-1">
                          <StickyNote className="size-3" />
                          Internal, not sent · {msg.sentByUserName ?? "Staff"}
                        </span>
                        <span>{formatDateTimeIN(msg.createdAt)}</span>
                      </div>
                      <SafeMessageText text={msg.body} />
                    </div>
                  );
                }

                const isOutbound = msg.direction === "outbound";
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col",
                      isOutbound ? "items-end" : "items-start",
                    )}
                    data-testid={`message-bubble-${msg.id}`}
                  >
                    <div
                      className={cn(
                        "max-w-[82%] rounded-xl px-3.5 py-2 text-xs shadow-xs sm:max-w-[70%]",
                        isOutbound
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-foreground",
                      )}
                    >
                      {msg.kind === "template" && (
                        <div className="mb-1 flex items-center gap-1.5">
                          <Badge
                            variant="secondary"
                            className="h-4 px-1 text-[9px] font-medium"
                          >
                            Template{msg.templateName ? `: ${msg.templateName}` : ""}
                          </Badge>
                        </div>
                      )}
                      <SafeMessageText text={msg.body} />
                      {msg.status === "failed" && msg.errorMessage && (
                        <div
                          className="mt-1.5 rounded bg-destructive/20 px-2 py-1 text-[10px] text-destructive-foreground"
                          data-testid={`message-failed-reason-${msg.id}`}
                        >
                          Delivery failed: {msg.errorMessage}
                        </div>
                      )}
                      <div
                        className={cn(
                          "mt-1 flex items-center justify-end gap-1.5 text-[10px]",
                          isOutbound
                            ? "text-primary-foreground/75"
                            : "text-muted-foreground",
                        )}
                      >
                        {isOutbound && msg.isSimulated && (
                          <span>Simulated •</span>
                        )}
                        <span>{formatDateTimeIN(msg.createdAt)}</span>
                        {isOutbound && <DeliveryTicks status={msg.status} />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}

        {/* Optimistic / Failed messages */}
        {pendingItems.map((item) => (
          <div key={item.clientMessageId} className="flex flex-col items-end">
            <div
              className={cn(
                "max-w-[75%] rounded-xl px-3.5 py-2 text-xs",
                item.status === "failed"
                  ? "border border-destructive bg-destructive/15 text-foreground"
                  : "bg-primary/70 text-primary-foreground",
              )}
            >
              <SafeMessageText text={item.body} />
              <div className="mt-1 flex items-center justify-end gap-2 text-[10px]">
                {item.status === "sending" ? (
                  <span>Sending...</span>
                ) : (
                  <>
                    <span className="text-destructive">{item.errorMessage}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-5 px-1.5 text-[10px]"
                      onClick={() => void handleRetryPending(item)}
                    >
                      <RefreshCw className="mr-1 size-2.5" />
                      Retry
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Composer */}
      <div className="border-t border-border bg-card p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-md bg-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setComposerMode("reply")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                composerMode === "reply"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
            >
              Customer Reply
            </button>
            <button
              type="button"
              onClick={() => setComposerMode("note")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                composerMode === "note"
                  ? "bg-amber-100 text-amber-950 shadow-xs dark:bg-amber-900 dark:text-amber-100"
                  : "text-muted-foreground",
              )}
            >
              Internal Note
            </button>
          </div>

          <div className="relative flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setSavedRepliesOpen((o) => !o)}
            >
              <Bookmark className="mr-1 size-3.5" />
              Saved Replies
            </Button>
            {savedRepliesOpen && (
              <div className="absolute bottom-9 right-0 z-30 w-72 rounded-md border border-border bg-popover p-2 shadow-lg">
                <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
                  Insert Quick Reply
                </div>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {(savedRepliesQuery.data?.items ?? []).map((sr) => (
                    <button
                      key={sr.id}
                      type="button"
                      className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                      onClick={() => {
                        setDraft((prev) =>
                          prev.trim() ? `${prev.trim()}\n${sr.body}` : sr.body,
                        );
                        setSavedRepliesOpen(false);
                        activeTextareaRef.current?.focus();
                      }}
                    >
                      <div className="font-medium text-foreground">{sr.title}</div>
                      <div className="line-clamp-1 text-[10px] text-muted-foreground">
                        {sr.body}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <textarea
          ref={activeTextareaRef}
          aria-label={
            composerMode === "note" ? "Internal staff note" : "Reply message"
          }
          rows={3}
          maxLength={4096}
          disabled={isReplyDisabledByWindow}
          placeholder={
            composerMode === "note"
              ? "Write an internal staff note (never sent to the customer)..."
              : isReplyDisabledByWindow
                ? "Outside 24h window — click Choose Template above to message this contact."
                : "Type your message (Enter to send, Shift+Enter for new line)..."
          }
          className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSubmitComposer();
            }
          }}
        />

        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {draft.length.toLocaleString("en-IN")} / 4,096 chars •{" "}
            {composerMode === "note"
              ? "Internal staff only"
              : "Plain text only (no HTML)"}
          </span>
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={
              isReplyDisabledByWindow ||
              !draft.trim() ||
              sendTextMutation.isPending ||
              noteMutation.isPending
            }
            onClick={() => void handleSubmitComposer()}
            data-testid="send-message-btn"
          >
            <Send className="mr-1.5 size-3.5" />
            {composerMode === "note" ? "Save Note" : "Send (Simulated)"}
          </Button>
        </div>
      </div>

      <TemplatePickerDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        leadContext={detail.leadContext}
        contactName={conv.contact.fullName}
        isSending={sendTemplateMutation.isPending}
        onSendTemplate={handleSendTemplate}
      />
    </div>
  );
}
