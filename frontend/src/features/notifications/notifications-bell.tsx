"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDateTimeIN } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  useDemoSchedulerPoller,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationsQuery,
  useRuntimeConfigQuery,
} from "./queries";

function playSubtleChime() {
  try {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
  } catch {
    // Ignore autoplay blocks
  }
}

export function NotificationsBell() {
  const cfgQuery = useRuntimeConfigQuery();
  useDemoSchedulerPoller(Boolean(cfgQuery.data?.demoMode));

  const notifQuery = useNotificationsQuery();
  const markRead = useMarkNotificationReadMutation();
  const markAllRead = useMarkAllNotificationsReadMutation();

  const [soundEnabled, setSoundEnabled] = useState(false);
  const prevUnreadRef = useRef<number | null>(null);

  const unreadCount = notifQuery.data?.unreadCount ?? 0;
  const items = useMemo(() => notifQuery.data?.items ?? [], [notifQuery.data?.items]);

  useEffect(() => {
    if (
      prevUnreadRef.current !== null &&
      unreadCount > prevUnreadRef.current
    ) {
      const latest = items[0];
      if (latest) {
        toast.info(latest.title, { description: latest.body });
      }
      if (soundEnabled) {
        playSubtleChime();
      }
    }
    if (notifQuery.data) {
      prevUnreadRef.current = unreadCount;
    }
  }, [unreadCount, notifQuery.data, items, soundEnabled]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className="relative"
          data-testid="notifications-bell-btn"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground"
              data-testid="notifications-unread-badge"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 sm:w-96">
        <DropdownMenuLabel className="flex items-center justify-between gap-2 py-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">Notifications</span>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                {unreadCount} unread
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              aria-label={soundEnabled ? "Mute alert sound" : "Enable alert sound"}
              onClick={() => setSoundEnabled((prev) => !prev)}
            >
              {soundEnabled ? (
                <Volume2 className="size-3.5 text-primary" />
              ) : (
                <VolumeX className="size-3.5 text-muted-foreground" />
              )}
            </Button>
            {unreadCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                disabled={markAllRead.isPending}
                onClick={() => void markAllRead.mutateAsync()}
              >
                <CheckCheck className="mr-1 size-3" />
                Mark all read
              </Button>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">
              No alerts yet. SLA, inbox, and automation alerts appear here.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    "px-3 py-2.5 text-xs transition-colors hover:bg-muted/60",
                    !item.isRead && "bg-primary/5",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "font-medium text-foreground",
                        item.type === "sla_breach" && "text-destructive",
                      )}
                    >
                      {item.title}
                    </span>
                    {!item.isRead && (
                      <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                    {item.body}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{formatDateTimeIN(item.createdAt)}</span>
                    <div className="flex items-center gap-2">
                      {!item.isRead && (
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          onClick={() => void markRead.mutateAsync(item.id)}
                        >
                          Mark read
                        </button>
                      )}
                      {item.linkUrl && (
                        <Link
                          href={item.linkUrl}
                          className="font-medium text-primary hover:underline"
                          onClick={() => {
                            if (!item.isRead) {
                              void markRead.mutateAsync(item.id);
                            }
                          }}
                        >
                          Open →
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
