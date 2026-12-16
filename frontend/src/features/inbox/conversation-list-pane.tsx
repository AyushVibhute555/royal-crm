"use client";

import {
  AlertCircle,
  Camera,
  MessageCircle,
  MessagesSquare,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { InboxConversationItem } from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";
import { cn } from "@/lib/utils";

export type InboxScope =
  | "all"
  | "unassigned"
  | "mine"
  | "needs_reply"
  | "unread";

export function channelIcon(channel: InboxConversationItem["channel"]) {
  switch (channel) {
    case "instagram":
      return <Camera className="size-3.5 text-pink-600 dark:text-pink-400" />;
    case "messenger":
      return <MessagesSquare className="size-3.5 text-blue-600 dark:text-blue-400" />;
    default:
      return <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" />;
  }
}

export function ConversationListPane({
  items,
  isLoading,
  isError,
  errorMessage,
  selectedId,
  scope,
  channel,
  search,
  hasMore,
  onSelectConversation,
  onChangeScope,
  onChangeChannel,
  onChangeSearch,
  onLoadMore,
}: {
  items: InboxConversationItem[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  selectedId: string | null;
  scope: InboxScope;
  channel: "" | "whatsapp" | "instagram" | "messenger";
  search: string;
  hasMore: boolean;
  onSelectConversation: (id: string) => void;
  onChangeScope: (scope: InboxScope) => void;
  onChangeChannel: (ch: "" | "whatsapp" | "instagram" | "messenger") => void;
  onChangeSearch: (q: string) => void;
  onLoadMore: () => void;
}) {
  const scopes: Array<{ id: InboxScope; label: string }> = [
    { id: "all", label: "All" },
    { id: "unassigned", label: "Unassigned" },
    { id: "mine", label: "Mine" },
    { id: "needs_reply", label: "Needs reply" },
    { id: "unread", label: "Unread" },
  ];

  return (
    <div
      className="flex h-full flex-col border-r border-border bg-card"
      data-testid="inbox-list-pane"
    >
      <div className="space-y-2.5 border-b border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Conversations
          </h2>
          <select
            aria-label="Filter channel"
            className="h-7 rounded border border-input bg-background px-2 text-xs"
            value={channel}
            onChange={(e) =>
              onChangeChannel(
                e.target.value as "" | "whatsapp" | "instagram" | "messenger",
              )
            }
          >
            <option value="">All channels</option>
            <option value="whatsapp">WhatsApp (Sim)</option>
            <option value="instagram">Instagram (Sim)</option>
            <option value="messenger">Messenger (Sim)</option>
          </select>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
          <Input
            aria-label="Search conversations"
            placeholder="Search lead, message, locality..."
            className="h-8 pl-8 text-xs"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {scopes.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onChangeScope(s.id)}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                scope === s.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-16 w-full" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center gap-2 p-4 text-xs text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{errorMessage ?? "Unable to load inbox conversations"}</span>
          </div>
        ) : items.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No conversations match the current filter.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((conv) => {
              const active = conv.id === selectedId;
              const initials = conv.contact.fullName
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0] ?? "")
                .join("")
                .toUpperCase();

              return (
                <li key={conv.id}>
                  <button
                    type="button"
                    data-testid={`inbox-conv-row-${conv.id}`}
                    onClick={() => onSelectConversation(conv.id)}
                    className={cn(
                      "w-full space-y-1.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active && "bg-muted/80",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                          {initials || "?"}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {channelIcon(conv.channel)}
                            <span className="truncate text-xs font-semibold text-foreground">
                              {conv.leadName ?? conv.contact.fullName}
                            </span>
                          </div>
                          <div className="truncate text-[10px] text-muted-foreground">
                            {conv.contact.phone ?? "No phone"}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[10px] text-muted-foreground">
                          {formatDateTimeIN(conv.lastMessageAt).split(",")[0]}
                        </span>
                        {conv.unreadMessagesCount > 0 && (
                          <span
                            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground"
                            data-testid={`unread-badge-${conv.id}`}
                          >
                            {conv.unreadMessagesCount}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="line-clamp-1 text-[11px] text-muted-foreground">
                      {conv.lastMessagePreview ?? "No messages yet"}
                    </p>

                    <div className="flex flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className="h-4 px-1 text-[9px] font-normal"
                      >
                        Simulated
                      </Badge>
                      {conv.status === "closed" && (
                        <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                          Closed
                        </Badge>
                      )}
                      {!conv.serviceWindow.isOpen && (
                        <Badge
                          variant="outline"
                          className="h-4 border-amber-400 px-1 text-[9px] text-amber-700 dark:text-amber-300"
                        >
                          {conv.serviceWindow.hasInbound ? "24h expired" : "Template only"}
                        </Badge>
                      )}
                      {conv.assignedUserName ? (
                        <span className="ml-auto truncate text-[10px] text-muted-foreground">
                          {conv.assignedUserName}
                        </span>
                      ) : (
                        <span className="ml-auto text-[10px] font-medium text-amber-700 dark:text-amber-400">
                          Unassigned
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {hasMore && (
          <div className="border-t border-border p-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={onLoadMore}
            >
              Load older conversations
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
