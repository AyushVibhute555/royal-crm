"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpDown, ExternalLink, Lock } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import type { LeadItem } from "@/lib/api-client";
import { formatIndianCompact } from "@/lib/format";
import {
  formatSourceLabel,
  formatStageLabel,
  getScoreBandVariant,
  getStageBadgeVariant,
} from "./constants";

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function buildLeadColumns(params: {
  selectedIds: Set<string>;
  allVisibleSelected: boolean;
  onToggleSelectAll: () => void;
  onToggleRow: (id: string) => void;
  onOpenDrawer: (id: string) => void;
  onSort: (column: "fullName" | "stage" | "score" | "lastActivityAt") => void;
}): ColumnDef<LeadItem>[] {
  const {
    selectedIds,
    allVisibleSelected,
    onToggleSelectAll,
    onToggleRow,
    onOpenDrawer,
    onSort,
  } = params;

  return [
    {
      id: "select",
      header: () => (
        <Checkbox
          aria-label="Select all visible leads"
          checked={allVisibleSelected}
          onCheckedChange={onToggleSelectAll}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          aria-label={`Select ${row.original.fullName ?? "lead"}`}
          checked={selectedIds.has(row.original.id)}
          onCheckedChange={() => onToggleRow(row.original.id)}
        />
      ),
      enableHiding: false,
    },
    {
      id: "fullName",
      header: () => (
        <button
          type="button"
          onClick={() => onSort("fullName")}
          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary"
        >
          Lead <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: ({ row }) => {
        const lead = row.original;
        return (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenDrawer(lead.id)}
              className="text-left font-medium text-foreground hover:text-primary hover:underline"
            >
              {lead.fullName ?? "Restricted"}
            </button>
            <Link
              href={`/leads/${lead.id}`}
              aria-label={`Open full page for ${lead.fullName ?? "lead"}`}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        );
      },
    },
    {
      id: "contact",
      header: "Contact",
      cell: ({ row }) => {
        const c = row.original.contact;
        const phoneText = c.phone ?? c.maskedPhone ?? "—";
        const emailText = c.email ?? c.maskedEmail;
        return (
          <div className="space-y-0.5 text-xs">
            <div className="flex items-center gap-1 font-mono text-foreground">
              {c.canReveal && <Lock className="h-3 w-3 text-warning" />}
              <span>{phoneText}</span>
            </div>
            {emailText && (
              <div className="truncate max-w-44 text-muted-foreground">
                {emailText}
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: "stage",
      header: () => (
        <button
          type="button"
          onClick={() => onSort("stage")}
          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary"
        >
          Stage <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: ({ row }) => (
        <Badge variant={getStageBadgeVariant(row.original.stage)}>
          {formatStageLabel(row.original.stage)}
        </Badge>
      ),
    },
    {
      id: "score",
      header: () => (
        <button
          type="button"
          onClick={() => onSort("score")}
          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary"
        >
          Score <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: ({ row }) => (
        <div
          className="inline-flex items-center gap-1.5"
          title={row.original.scoreReasons.join(" • ") || row.original.scoreLabel}
        >
          <Badge variant={getScoreBandVariant(row.original.scoreBand)}>
            {row.original.scoreBand.toUpperCase()}
          </Badge>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {row.original.score}
          </span>
        </div>
      ),
    },
    {
      id: "source",
      header: "Source",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          {formatSourceLabel(row.original.source)}
        </span>
      ),
    },
    {
      id: "project",
      header: "Project",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          {row.original.projectName ?? "—"}
        </span>
      ),
    },
    {
      id: "locality",
      header: "Locality",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.locality ?? "—"}
        </span>
      ),
    },
    {
      id: "budget",
      header: "Budget",
      cell: ({ row }) => {
        const min = row.original.budgetMinInr;
        const max = row.original.budgetMaxInr;
        if (!min && !max) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {min ? formatIndianCompact(min) : "?"} –{" "}
            {max ? formatIndianCompact(max) : "?"}
          </span>
        );
      },
    },
    {
      id: "owner",
      header: "Advisor",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          {row.original.ownerName ?? "Unassigned"}
        </span>
      ),
    },
    {
      id: "tags",
      header: "Tags",
      cell: ({ row }) => {
        const tags = row.original.tags;
        if (!tags.length) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {tags.slice(0, 2).map((t) => (
              <Badge key={t} variant="outline" className="text-[11px]">
                #{t}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      id: "lastActivity",
      header: () => (
        <button
          type="button"
          onClick={() => onSort("lastActivityAt")}
          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary"
        >
          Last activity <ArrowUpDown className="h-3 w-3" />
        </button>
      ),
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {formatShortDate(row.original.lastActivityAt)}
        </span>
      ),
    },
  ];
}
