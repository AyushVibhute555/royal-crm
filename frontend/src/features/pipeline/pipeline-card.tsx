"use client";

import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Calendar,
  FileSpreadsheet,
  Globe,
  GripVertical,
  MessageCircle,
  MoreHorizontal,
  Share2,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PipelineCardItem } from "@/lib/api-client";
import { formatIndianCompact } from "@/lib/format";
import {
  LEAD_STAGES,
  formatSourceLabel,
  getScoreBandVariant,
} from "../leads/constants";

function formatRelativeTouch(iso: string): string {
  const diffMin = Math.max(
    1,
    Math.floor((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function SourceIcon({ source }: { source: string }) {
  switch (source) {
    case "whatsapp":
      return <MessageCircle className="h-3.5 w-3.5 text-success" />;
    case "meta":
    case "linkedin":
      return <Share2 className="h-3.5 w-3.5 text-accent" />;
    case "import":
      return <FileSpreadsheet className="h-3.5 w-3.5 text-primary" />;
    case "event":
      return <Calendar className="h-3.5 w-3.5 text-warning" />;
    case "referral":
      return <Users className="h-3.5 w-3.5 text-primary" />;
    default:
      return <Globe className="h-3.5 w-3.5 text-muted-foreground" />;
  }
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";
}

interface PipelineCardProps {
  card: PipelineCardItem;
  isAgent: boolean;
  onOpenLead: (id: string) => void;
  onRequestStageMove: (card: PipelineCardItem, targetStage: string) => void;
  isOverlay?: boolean;
}

export function PipelineCard({
  card,
  isAgent,
  onOpenLead,
  onRequestStageMove,
  isOverlay,
}: PipelineCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: card.id,
      data: { card },
    });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  const value = card.budgetMaxInr ?? card.budgetMinInr;

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      style={isOverlay ? undefined : style}
      data-testid={`pipeline-card-${card.id}`}
      className={`group rounded-md border border-border bg-card p-3 shadow-2xs transition-shadow ${
        isDragging ? "opacity-40" : "hover:border-primary/40 hover:shadow-sm"
      } ${isOverlay ? "rotate-1 shadow-lg" : ""}`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-start gap-1.5">
          <button
            type="button"
            aria-label={`Drag ${card.fullName ?? "lead"}`}
            data-testid={`drag-handle-${card.id}`}
            {...(isOverlay ? {} : listeners)}
            {...(isOverlay ? {} : attributes)}
            className="mt-0.5 shrink-0 cursor-grab rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenLead(card.id)}
            className="truncate text-left text-sm font-semibold text-foreground hover:text-primary hover:underline"
          >
            {card.fullName ?? "Restricted"}
          </button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Move to... (${card.fullName ?? "lead"})`}
              className="h-6 w-6 shrink-0 p-0 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuLabel>Move to...</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {LEAD_STAGES.map((st) => {
              const blockedBooked = isAgent && st.value === "booked";
              return (
                <DropdownMenuItem
                  key={st.value}
                  disabled={st.value === card.stage || blockedBooked}
                  onClick={() => onRequestStageMove(card, st.value)}
                >
                  {st.label}
                  {blockedBooked ? " (Mgr+)" : ""}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span
          className="inline-flex items-center gap-1"
          title={formatSourceLabel(card.source)}
        >
          <SourceIcon source={card.source} />
          <span>{formatSourceLabel(card.source)}</span>
        </span>
        {card.locality && (
          <>
            <span>•</span>
            <span className="truncate max-w-28">{card.locality}</span>
          </>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge
          variant={getScoreBandVariant(card.scoreBand)}
          className="px-1.5 py-0 text-[10px]"
        >
          {card.scoreBand.toUpperCase()} {card.score}
        </Badge>
        {value ? (
          <span className="font-mono text-[11px] font-medium tabular-nums text-foreground">
            {formatIndianCompact(value)}
          </span>
        ) : null}
        {card.slaWarning && (
          <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
            <AlertTriangle className="h-2.5 w-2.5" />
            SLA
          </Badge>
        )}
        {card.bookingDetailsPending && (
          <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
            Booking details pending
          </Badge>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <Avatar className="h-5 w-5">
            <AvatarFallback className="text-[9px]">
              {getInitials(card.ownerName)}
            </AvatarFallback>
          </Avatar>
          <span className="truncate max-w-24">
            {card.ownerName ?? "Unassigned"}
          </span>
        </div>
        <span>{formatRelativeTouch(card.lastActivityAt)}</span>
      </div>
    </div>
  );
}
