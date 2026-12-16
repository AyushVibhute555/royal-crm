"use client";

import { Columns3, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/textarea";
import type { LeadOptionsResponse } from "@/lib/api-client";
import {
  LEAD_COLUMN_CATALOG,
  LEAD_SOURCES,
  LEAD_STAGES,
} from "./constants";
import type { LeadsFilterState } from "./queries";

interface LeadsFiltersProps {
  filters: LeadsFilterState;
  searchInput: string;
  onSearchChange: (val: string) => void;
  onPatchFilters: (patch: Partial<LeadsFilterState>) => void;
  onResetFilters: () => void;
  options?: LeadOptionsResponse;
  isAgent: boolean;
  visibleColumns: string[];
  onToggleColumn: (colId: string) => void;
}

export function LeadsFilters({
  filters,
  searchInput,
  onSearchChange,
  onPatchFilters,
  onResetFilters,
  options,
  isAgent,
  visibleColumns,
  onToggleColumn,
}: LeadsFiltersProps) {
  const [showMore, setShowMore] = useState(false);

  const activeFilterCount = [
    filters.stage,
    filters.source,
    filters.projectId,
    filters.campaignId,
    filters.ownerId,
    filters.locality,
    filters.tag,
    filters.dateFrom,
    filters.dateTo,
  ].filter(Boolean).length;

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search leads"
            placeholder="Search name, phone, email, or locality..."
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-8"
          />
        </div>

        <NativeSelect
          aria-label="Filter by stage"
          className="w-40"
          value={filters.stage ?? ""}
          onChange={(e) =>
            onPatchFilters({ stage: e.target.value || undefined, page: 1 })
          }
        >
          <option value="">All stages</option>
          {LEAD_STAGES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by source"
          className="w-40"
          value={filters.source ?? ""}
          onChange={(e) =>
            onPatchFilters({ source: e.target.value || undefined, page: 1 })
          }
        >
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by project"
          className="w-44"
          value={filters.projectId ?? ""}
          onChange={(e) =>
            onPatchFilters({ projectId: e.target.value || undefined, page: 1 })
          }
        >
          <option value="">All projects</option>
          {(options?.projects ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>

        <Button
          type="button"
          variant={showMore || activeFilterCount > 3 ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowMore((prev) => !prev)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          More filters
          {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <Columns3 className="h-3.5 w-3.5" />
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {LEAD_COLUMN_CATALOG.map((col) => (
              <DropdownMenuCheckboxItem
                key={col.id}
                checked={visibleColumns.includes(col.id)}
                disabled={col.id === "fullName"}
                onCheckedChange={() => onToggleColumn(col.id)}
              >
                {col.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {(activeFilterCount > 0 || searchInput.trim().length > 0) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        )}
      </div>

      {showMore && (
        <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-5">
          {!isAgent && (
            <NativeSelect
              aria-label="Filter by advisor"
              value={filters.ownerId ?? ""}
              onChange={(e) =>
                onPatchFilters({ ownerId: e.target.value || undefined, page: 1 })
              }
            >
              <option value="">All advisors</option>
              <option value="unassigned">Unassigned</option>
              {(options?.owners ?? [])
                .filter((o) => o.role !== "marketing")
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </NativeSelect>
          )}

          <NativeSelect
            aria-label="Filter by campaign"
            value={filters.campaignId ?? ""}
            onChange={(e) =>
              onPatchFilters({ campaignId: e.target.value || undefined, page: 1 })
            }
          >
            <option value="">All campaigns</option>
            {(options?.campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            aria-label="Filter by locality"
            value={filters.locality ?? ""}
            onChange={(e) =>
              onPatchFilters({ locality: e.target.value || undefined, page: 1 })
            }
          >
            <option value="">All localities</option>
            {(options?.localities ?? []).map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            aria-label="Filter by tag"
            value={filters.tag ?? ""}
            onChange={(e) =>
              onPatchFilters({ tag: e.target.value || undefined, page: 1 })
            }
          >
            <option value="">All tags</option>
            {(options?.tags ?? []).map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </NativeSelect>

          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              aria-label="From date"
              value={filters.dateFrom ?? ""}
              onChange={(e) =>
                onPatchFilters({ dateFrom: e.target.value || undefined, page: 1 })
              }
            />
            <Input
              type="date"
              aria-label="To date"
              value={filters.dateTo ?? ""}
              onChange={(e) =>
                onPatchFilters({ dateTo: e.target.value || undefined, page: 1 })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
