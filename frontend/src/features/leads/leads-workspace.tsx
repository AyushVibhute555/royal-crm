"use client";

import { useEffect, useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  AlertCircle,
  Download,
  Kanban,
  Plus,
  Upload,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SavedViewItem } from "@/lib/api-client";
import { formatNumberIN } from "@/lib/format";
import { BulkActionsBar } from "./bulk-actions-bar";
import { buildLeadColumns } from "./columns";
import { DEFAULT_VISIBLE_COLUMNS, LEAD_COLUMN_CATALOG } from "./constants";
import { CreateLeadDialog } from "./create-lead-dialog";
import { CsvExportDialog } from "./csv-export-dialog";
import { CsvImportDialog } from "./csv-import-dialog";
import { LeadDetailDrawer } from "./lead-detail-drawer";
import { LeadsFilters } from "./leads-filters";
import { NewLeadsBanner } from "./new-leads-banner";
import {
  leadsKeys,
  useLeadOptionsQuery,
  useLeadsListQuery,
  useSavedViewsQuery,
  type LeadsFilterState,
} from "./queries";
import { SavedViewsBar } from "./saved-views-bar";

interface LeadsWorkspaceProps {
  userRole: string;
}

const INITIAL_FILTERS: LeadsFilterState = {
  page: 1,
  pageSize: 20,
  sortBy: "createdAt",
  sortDir: "desc",
};

export function LeadsWorkspace({ userRole }: LeadsWorkspaceProps) {
  const isAgent = userRole === "agent";
  const canImportCsv = userRole === "owner_admin" || userRole === "manager";
  const canExportCsv = userRole === "owner_admin";

  const [filters, setFilters] = useState<LeadsFilterState>(INITIAL_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    DEFAULT_VISIBLE_COLUMNS,
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drawerLeadId, setDrawerLeadId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => {
        const clean = searchInput.trim() || undefined;
        if (prev.q === clean) return prev;
        return { ...prev, q: clean, page: 1 };
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listQuery = useLeadsListQuery(filters);
  const optionsQuery = useLeadOptionsQuery();
  const viewsQuery = useSavedViewsQuery();

  const items = useMemo(
    () => listQuery.data?.items ?? [],
    [listQuery.data?.items],
  );
  const total = listQuery.data?.total ?? 0;
  const totalPages = listQuery.data?.totalPages ?? 1;

  const allVisibleSelected =
    items.length > 0 && items.every((item) => selectedIds.has(item.id));

  const columnVisibility: VisibilityState = useMemo(() => {
    const state: VisibilityState = { select: true };
    for (const col of LEAD_COLUMN_CATALOG) {
      state[col.id] = visibleColumns.includes(col.id);
    }
    return state;
  }, [visibleColumns]);

  const columns = useMemo(
    () =>
      buildLeadColumns({
        selectedIds,
        allVisibleSelected,
        onToggleSelectAll: () => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (allVisibleSelected) {
              for (const item of items) next.delete(item.id);
            } else {
              for (const item of items) next.add(item.id);
            }
            return next;
          });
        },
        onToggleRow: (id) => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          });
        },
        onOpenDrawer: (id) => setDrawerLeadId(id),
        onSort: (col) => {
          setFilters((prev) => ({
            ...prev,
            sortBy: col,
            sortDir:
              prev.sortBy === col && prev.sortDir === "desc" ? "asc" : "desc",
            page: 1,
          }));
        },
      }),
    [selectedIds, allVisibleSelected, items],
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: items,
    columns,
    state: { columnVisibility },
    manualSorting: true,
    manualPagination: true,
    getCoreRowModel: getCoreRowModel(),
  });

  const handlePatchFilters = (patch: Partial<LeadsFilterState>) => {
    setActiveViewId(null);
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleResetFilters = () => {
    setActiveViewId(null);
    setSearchInput("");
    setFilters(INITIAL_FILTERS);
    setVisibleColumns(DEFAULT_VISIBLE_COLUMNS);
  };

  const handleApplyView = (view: SavedViewItem) => {
    const raw = (view.filtersJson ?? {}) as Record<string, string | undefined>;
    setActiveViewId(view.id);
    setSearchInput(raw.q ?? "");
    setFilters({
      ...INITIAL_FILTERS,
      q: raw.q,
      stage: raw.stage,
      source: raw.source,
      campaignId: raw.campaignId,
      projectId: raw.projectId,
      ownerId: raw.ownerId,
      locality: raw.locality,
      tag: raw.tag,
      dateFrom: raw.dateFrom,
      dateTo: raw.dateTo,
      sortBy:
        (view.sortJson?.sortBy as LeadsFilterState["sortBy"] | undefined) ??
        "createdAt",
      sortDir: view.sortJson?.sortDir ?? "desc",
    });
    if (view.columnsJson && view.columnsJson.length > 0) {
      setVisibleColumns(view.columnsJson);
    }
  };

  const toggleColumn = (colId: string) => {
    if (colId === "fullName") return;
    setVisibleColumns((prev) =>
      prev.includes(colId) ? prev.filter((c) => c !== colId) : [...prev, colId],
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Leads
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAgent
              ? "Showing leads assigned to you. Unmasked phone numbers require a logged reveal."
              : `${formatNumberIN(total)} buyer enquiries across channels and projects.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/pipeline"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted"
          >
            <Kanban className="h-4 w-4" />
            Board view
          </Link>
          {canImportCsv && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </Button>
          )}
          {canExportCsv && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setExportOpen(true)}
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          )}
          {!isAgent && (
            <Button
              type="button"
              variant={
                filters.ownerId === "unassigned" ? "default" : "outline"
              }
              onClick={() =>
                handlePatchFilters({
                  ownerId:
                    filters.ownerId === "unassigned" ? undefined : "unassigned",
                  page: 1,
                })
              }
            >
              Unassigned
            </Button>
          )}
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New lead
          </Button>
        </div>
      </div>

      <NewLeadsBanner queryKeysToInvalidate={[leadsKeys.all]} />

      <SavedViewsBar
        views={viewsQuery.data ?? []}
        activeViewId={activeViewId}
        filters={filters}
        visibleColumns={visibleColumns}
        onApplyView={handleApplyView}
        onResetAll={handleResetFilters}
      />

      <LeadsFilters
        filters={filters}
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        onPatchFilters={handlePatchFilters}
        onResetFilters={handleResetFilters}
        options={optionsQuery.data}
        isAgent={isAgent}
        visibleColumns={visibleColumns}
        onToggleColumn={toggleColumn}
      />

      <BulkActionsBar
        selectedIds={Array.from(selectedIds)}
        isAgent={isAgent}
        options={optionsQuery.data}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {listQuery.isLoading ? (
        <div className="space-y-2 rounded-lg border border-border bg-card p-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
          <div className="font-medium text-destructive">
            Failed to load leads
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {listQuery.error instanceof Error
              ? listQuery.error.message
              : "Request error"}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void listQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
          <Users className="mx-auto mb-2 h-7 w-7 text-muted-foreground" />
          <div className="font-medium text-foreground">
            No leads match these filters
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing search filters or add a new buyer enquiry.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={handleResetFilters}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((header) => (
                      <th
                        key={header.id}
                        className="whitespace-nowrap px-3 py-2.5 font-semibold"
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-border">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        className="whitespace-nowrap px-3 py-2.5"
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              Page {formatNumberIN(filters.page)} of{" "}
              {formatNumberIN(totalPages)} ({formatNumberIN(total)} total leads)
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={filters.page <= 1}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, page: prev.page - 1 }))
                }
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={filters.page >= totalPages}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, page: prev.page + 1 }))
                }
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      <CreateLeadDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        options={optionsQuery.data}
        isAgent={isAgent}
        onCreated={(id) => setDrawerLeadId(id)}
      />

      <LeadDetailDrawer
        leadId={drawerLeadId}
        onClose={() => setDrawerLeadId(null)}
        options={optionsQuery.data}
        isAgent={isAgent}
      />

      {canImportCsv && (
        <CsvImportDialog open={importOpen} onOpenChange={setImportOpen} />
      )}
      {canExportCsv && (
        <CsvExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          filters={filters}
        />
      )}
    </div>
  );
}
