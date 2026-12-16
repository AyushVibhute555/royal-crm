"use client";

import { AlertCircle, ArrowRight, Building2, ShieldCheck, Trees } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatIndianCompact, formatNumberIN } from "@/lib/format";
import { useProjectsListQuery } from "./queries";

interface InventoryProjectsViewProps {
  userRole: string;
}

export function InventoryProjectsView({ userRole }: InventoryProjectsViewProps) {
  const isMarketing = userRole === "marketing";
  const projectsQuery = useProjectsListQuery();

  if (projectsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (projectsQuery.isError || !projectsQuery.data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
        <div className="font-medium text-destructive">
          Unable to load inventory projects
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => void projectsQuery.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }

  const projects = projectsQuery.data.items;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Inventory
          </h1>
          <p className="text-sm text-muted-foreground">
            {isMarketing
              ? "Read-only project availability summary and starting prices (lead & hold details restricted)."
              : "Interactive plot boards, farm parcels, RERA status, and real-time holds across projects."}
          </p>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No projects configured yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {projects.map((proj) => {
            const c = proj.counts;
            const availPct = c.total > 0 ? (c.available / c.total) * 100 : 0;
            const holdPct = c.total > 0 ? (c.hold / c.total) * 100 : 0;
            const bookedPct = c.total > 0 ? ((c.booked + c.sold) / c.total) * 100 : 0;

            return (
              <Card key={proj.id} className="flex flex-col justify-between p-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {proj.projectType === "farm_land" ? (
                          <Trees className="h-4 w-4 text-success" />
                        ) : (
                          <Building2 className="h-4 w-4 text-primary" />
                        )}
                        <h2 className="font-display text-lg font-semibold text-foreground">
                          {proj.name}
                        </h2>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {proj.locality}, {proj.city} •{" "}
                        {proj.projectType === "farm_land"
                          ? "Farm Land Parcels"
                          : "Plotted Layout"}
                      </div>
                    </div>

                    <Badge
                      variant={
                        proj.reraStatus === "registered" ? "success" : "outline"
                      }
                      className="max-w-64 truncate text-[11px]"
                      title="Declared by the company, not legal advice"
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" />
                      {proj.reraStatus === "registered"
                        ? `RERA: ${proj.reraNumber}`
                        : proj.reraDeclaration ??
                          "Not applicable (as declared by company)"}
                    </Badge>
                  </div>

                  {proj.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {proj.description}
                    </p>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        Sales progress: {c.salesProgressPct}% (
                        {formatNumberIN(c.booked + c.sold)}/
                        {formatNumberIN(c.total)})
                      </span>
                      {proj.startingPriceInr !== null && (
                        <span className="font-mono font-semibold text-foreground">
                          From {formatIndianCompact(proj.startingPriceInr)}
                        </span>
                      )}
                    </div>

                    <div
                      aria-label={`${proj.name} inventory mix bar`}
                      className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        style={{ width: `${bookedPct}%` }}
                        className="bg-primary"
                        title={`Booked / Sold: ${c.booked + c.sold}`}
                      />
                      <div
                        style={{ width: `${holdPct}%` }}
                        className="bg-warning"
                        title={`On hold: ${c.hold}`}
                      />
                      <div
                        style={{ width: `${availPct}%` }}
                        className="bg-success"
                        title={`Available: ${c.available}`}
                      />
                    </div>

                    <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-success" />
                        Available: {formatNumberIN(c.available)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-warning" />
                        Hold: {formatNumberIN(c.hold)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-primary" />
                        Booked/Sold: {formatNumberIN(c.booked + c.sold)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <span className="text-[11px] text-muted-foreground">
                    RERA status declared by the company, not legal advice
                  </span>
                  {isMarketing ? (
                    <Badge variant="secondary" className="text-[11px]">
                      Summary only
                    </Badge>
                  ) : (
                    <Link
                      href={`/inventory/${proj.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      {proj.projectType === "farm_land"
                        ? "View parcels"
                        : "Open plot board"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
