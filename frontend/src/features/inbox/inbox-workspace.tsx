"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { InboxConversationItem } from "@/lib/api-client";
import {
  ConversationListPane,
  type InboxScope,
} from "./conversation-list-pane";
import { ConversationThreadPane } from "./conversation-thread-pane";
import { LeadContextPanel } from "./lead-context-panel";
import {
  useInboxConversationDetailQuery,
  useInboxConversationsQuery,
  useUpdateConversationStatusMutation,
} from "./queries";

export function InboxWorkspace({
  userRole,
  initialConversationId,
}: {
  userRole: string;
  initialConversationId?: string | null;
}) {
  const [scope, setScope] = useState<InboxScope>("all");
  const [channel, setChannel] = useState<
    "" | "whatsapp" | "instagram" | "messenger"
  >("");
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [loadedExtraPages, setLoadedExtraPages] = useState<
    InboxConversationItem[]
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialConversationId ?? null,
  );
  const [mobilePane, setMobilePane] = useState<"list" | "thread" | "context">(
    initialConversationId ? "thread" : "list",
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const listQuery = useInboxConversationsQuery({
    scope,
    ...(channel ? { channel } : {}),
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(cursor ? { cursor } : {}),
    limit: 25,
  });

  const items = useMemo(
    () =>
      cursor
        ? [...loadedExtraPages, ...(listQuery.data?.items ?? [])]
        : (listQuery.data?.items ?? []),
    [cursor, loadedExtraPages, listQuery.data?.items],
  );
  const effectiveSelectedId = selectedId ?? items[0]?.id ?? null;

  const detailQuery = useInboxConversationDetailQuery(effectiveSelectedId);
  const statusMutation = useUpdateConversationStatusMutation();

  const handleResetFilters = () => {
    setCursor(undefined);
    setLoadedExtraPages([]);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key === "j" || e.key === "k") {
        if (items.length === 0) return;
        e.preventDefault();
        const currentIdx = items.findIndex((c) => c.id === effectiveSelectedId);
        const nextIdx =
          e.key === "j"
            ? Math.min(items.length - 1, currentIdx + 1)
            : Math.max(0, currentIdx - 1);
        const next = items[nextIdx];
        if (next) {
          setSelectedId(next.id);
          setMobilePane("thread");
        }
        return;
      }
      if (e.key === "r") {
        e.preventDefault();
        composerRef.current?.focus();
        return;
      }
      if (e.key === "e" && effectiveSelectedId && detailQuery.data?.conversation) {
        e.preventDefault();
        const curr = detailQuery.data.conversation.status;
        const nextStatus = curr === "open" ? "closed" : "open";
        void statusMutation
          .mutateAsync({
            conversationId: effectiveSelectedId,
            status: nextStatus,
          })
          .then(() =>
            toast.success(
              nextStatus === "closed"
                ? "Conversation closed"
                : "Conversation reopened",
            ),
          );
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailQuery.data?.conversation, effectiveSelectedId, items, statusMutation]);

  return (
    <div className="flex h-[calc(100vh-5.5rem)] flex-col overflow-hidden rounded-lg border border-border bg-card">
      {/* Top Inbox Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="size-4 text-primary" />
          <h1 className="text-base font-semibold text-foreground">Inbox</h1>
          <Badge variant="outline" className="text-[10px]">
            WhatsApp, IG &amp; Messenger · Simulated
          </Badge>
          {typeof listQuery.data?.totalUnreadConversations === "number" && (
            <Badge variant="secondary" className="text-[10px]">
              {listQuery.data.totalUnreadConversations} unread
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {mobilePane === "thread" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs lg:hidden"
              onClick={() => setMobilePane("context")}
            >
              Lead Info
            </Button>
          )}
          {mobilePane === "context" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs lg:hidden"
              onClick={() => setMobilePane("thread")}
            >
              Back to Chat
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts help"
          >
            <HelpCircle className="mr-1 size-3.5" />
            Shortcuts (?)
          </Button>
        </div>
      </div>

      {/* Three-Pane Grid (single active pane on mobile) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)_330px]">
        <div
          className={
            mobilePane === "list" ? "min-h-0 block" : "min-h-0 hidden lg:block"
          }
        >
          <ConversationListPane
            items={items}
            isLoading={listQuery.isLoading && !cursor}
            isError={listQuery.isError}
            errorMessage={listQuery.error?.message}
            selectedId={effectiveSelectedId}
            scope={scope}
            channel={channel}
            search={search}
            hasMore={Boolean(listQuery.data?.hasMore)}
            onSelectConversation={(id) => {
              setSelectedId(id);
              setMobilePane("thread");
            }}
            onChangeScope={(s) => {
              handleResetFilters();
              setScope(s);
            }}
            onChangeChannel={(ch) => {
              handleResetFilters();
              setChannel(ch);
            }}
            onChangeSearch={(q) => {
              handleResetFilters();
              setSearch(q);
            }}
            onLoadMore={() => {
              if (listQuery.data?.nextCursor) {
                setLoadedExtraPages(items);
                setCursor(listQuery.data.nextCursor);
              }
            }}
          />
        </div>

        <div
          className={
            mobilePane === "thread" ? "min-h-0 block" : "min-h-0 hidden lg:block"
          }
        >
          <ConversationThreadPane
            detail={detailQuery.data}
            dataUpdatedAt={detailQuery.dataUpdatedAt}
            isLoading={detailQuery.isLoading && Boolean(effectiveSelectedId)}
            isError={detailQuery.isError}
            errorMessage={detailQuery.error?.message}
            userRole={userRole}
            composerRef={composerRef}
            onBackMobile={() => setMobilePane("list")}
          />
        </div>

        <div
          className={
            mobilePane === "context" ? "min-h-0 block" : "min-h-0 hidden lg:block"
          }
        >
          {effectiveSelectedId ? (
            <LeadContextPanel
              conversationId={effectiveSelectedId}
              leadContext={detailQuery.data?.leadContext ?? null}
            />
          ) : (
            <div className="flex h-full items-center justify-center border-l border-border bg-card p-6 text-xs text-muted-foreground">
              Lead context appears here.
            </div>
          )}
        </div>
      </div>

      {/* Keyboard Shortcuts Help Dialog */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inbox Keyboard Shortcuts</DialogTitle>
            <DialogDescription>
              Navigate conversations quickly when not typing inside an input.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-xs">
            <li className="flex items-center justify-between border-b border-border pb-1.5">
              <span>Next conversation</span>
              <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono">j</kbd>
            </li>
            <li className="flex items-center justify-between border-b border-border pb-1.5">
              <span>Previous conversation</span>
              <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono">k</kbd>
            </li>
            <li className="flex items-center justify-between border-b border-border pb-1.5">
              <span>Focus reply composer</span>
              <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono">r</kbd>
            </li>
            <li className="flex items-center justify-between border-b border-border pb-1.5">
              <span>Close or reopen conversation</span>
              <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono">e</kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Show shortcuts help</span>
              <kbd className="rounded border border-border bg-muted px-2 py-0.5 font-mono">?</kbd>
            </li>
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
