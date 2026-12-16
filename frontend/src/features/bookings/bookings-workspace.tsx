"use client";

import { useState } from "react";
import { AlertCircle, ArrowUpRight, RotateCcw, Search } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import { useProjectsListQuery } from "@/features/inventory/queries";
import { formatIndianCompact, formatINR } from "@/lib/format";
import { useBookingsListQuery, type BookingsListFilters } from "./queries";

export function BookingsWorkspace({ userRole }: { userRole: string }) {
  const isAgent = userRole === "agent";
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<BookingsListFilters>({
    page: 1,
    pageSize: 20,
  });

  const projectsQuery = useProjectsListQuery();
  const listQuery = useBookingsListQuery({
    ...filters,
    ...(searchInput.trim() ? { q: searchInput.trim() } : {}),
  });

  const kpis = listQuery.data?.kpis;
  const items = listQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Bookings
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAgent
              ? "Read-only view of confirmed & cancelled bookings for your assigned leads."
              : "Allotments, installment schedules (IST), and append-only banking payment ledger."}
          </p>
        </div>
        <Link
          href="/inventory"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted"
        >
          Open Inventory to Book
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">
            Total Booked Value ({kpis?.confirmedCount ?? 0} active)
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-foreground">
            {formatIndianCompact(kpis?.totalBookedValueInr ?? 0)}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {formatINR(kpis?.totalBookedValueInr ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Collected (Net)</div>
          <div className="mt-1 font-mono text-xl font-semibold text-success">
            {formatIndianCompact(kpis?.totalCollectedInr ?? 0)}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {formatINR(kpis?.totalCollectedInr ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Outstanding</div>
          <div className="mt-1 font-mono text-xl font-semibold text-foreground">
            {formatIndianCompact(kpis?.totalOutstandingInr ?? 0)}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {formatINR(kpis?.totalOutstandingInr ?? 0)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">
            Overdue ({kpis?.overdueCount ?? 0} bookings)
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-destructive">
            {formatIndianCompact(kpis?.totalOverdueInr ?? 0)}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            As of {listQuery.data?.serverDateIST ?? "today"} (IST)
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search bookings"
            placeholder="Search booking #, lead, plot..."
            className="pl-8"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setFilters((prev) => ({ ...prev, page: 1 }));
            }}
          />
        </div>
        <NativeSelect
          aria-label="Filter by status"
          value={filters.status ?? ""}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              page: 1,
              status:
                e.target.value === "confirmed" || e.target.value === "cancelled"
                  ? e.target.value
                  : undefined,
            }))
          }
        >
          <option value="">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="cancelled">Cancelled</option>
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by project"
          value={filters.projectId ?? ""}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              page: 1,
              projectId: e.target.value || undefined,
            }))
          }
        >
          <option value="">All projects</option>
          {(projectsQuery.data?.items ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Overdue filter"
          value={filters.overdue ?? ""}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              page: 1,
              overdue:
                e.target.value === "true" || e.target.value === "false"
                  ? e.target.value
                  : undefined,
            }))
          }
        >
          <option value="">All due states</option>
          <option value="true">Overdue only</option>
          <option value="false">On track / Settled</option>
        </NativeSelect>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSearchInput("");
            setFilters({ page: 1, pageSize: 20 });
          }}
        >
          <RotateCcw className="h-4 w-4" />
          Reset
        </Button>
      </div>

      {listQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : listQuery.isError ? (
        <Card className="border-destructive/40 bg-destructive/5 p-8 text-center">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
          <div className="font-medium text-destructive">
            Failed to load bookings
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => void listQuery.refetch()}
          >
            Retry
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No bookings match the selected filters.
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Booking #</th>
                <th className="px-3 py-2.5">Lead / Customer</th>
                <th className="px-3 py-2.5">Project & Unit</th>
                <th className="px-3 py-2.5 text-right">Agreed Price</th>
                <th className="px-3 py-2.5 text-right">Paid</th>
                <th className="px-3 py-2.5 text-right">Outstanding</th>
                <th className="px-3 py-2.5">Next Due (IST)</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2.5 font-mono font-semibold text-foreground">
                    <Link
                      href={`/bookings/${item.id}`}
                      className="hover:text-primary hover:underline"
                    >
                      {item.bookingNumber}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/leads/${item.leadId}`}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {item.leadName}
                    </Link>
                    {item.leadPhone && (
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.leadPhone}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-foreground">
                      {item.projectName}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.unitLabel}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-medium">
                    {formatINR(item.agreedPriceInr)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-success">
                    {formatINR(item.netPaidInr)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold">
                    {formatINR(item.outstandingInr)}
                  </td>
                  <td className="px-3 py-2.5">
                    {item.nextDueDate ? (
                      <div>
                        <div className="font-mono">{item.nextDueDate}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {formatINR(item.nextDueAmountInr ?? 0)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      <Badge
                        variant={
                          item.status === "confirmed" ? "success" : "secondary"
                        }
                        className="capitalize"
                      >
                        {item.status}
                      </Badge>
                      {item.isOverdue && (
                        <Badge variant="destructive">Overdue</Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Link
                      href={`/bookings/${item.id}`}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      View <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
