"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Edit3,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import { formatNumberIN } from "@/lib/format";
import {
  UNIT_OPTIONS,
  normalizeAreaUnit,
  type AreaUnit,
} from "@/lib/units";
import {
  BookingWizardDialog,
  type BookingWizardAssetPreset,
} from "@/features/bookings/booking-wizard-dialog";
import { CostSheetDialog } from "@/features/bookings/cost-sheet-dialog";
import { ProjectSampleDocsCard } from "@/features/bookings/project-sample-docs-card";
import { ShareWhatsappDialog } from "@/features/inbox/share-whatsapp-dialog";
import {
  EditPlotPriceDialog,
  EditReraDialog,
  ExtendHoldDialog,
  HoldAssetDialog,
  ReleaseHoldDialog,
} from "./hold-dialogs";
import { ParcelCardsGrid } from "./parcel-cards-grid";
import { PlotDetailPanel } from "./plot-detail-panel";
import {
  useProjectDetailQuery,
  type InventoryBoardFilters,
} from "./queries";
import { SvgPlotBoard } from "./svg-plot-board";

interface ProjectBoardViewProps {
  projectId: string;
  userRole: string;
  defaultUnit: string;
}

export function ProjectBoardView({
  projectId,
  userRole,
  defaultUnit,
}: ProjectBoardViewProps) {
  const isOwnerAdmin = userRole === "owner_admin";
  const canBookUnits = isOwnerAdmin || userRole === "manager";

  const [filters, setFilters] = useState<InventoryBoardFilters>({});
  const [areaUnit, setAreaUnit] = useState<AreaUnit>(() =>
    normalizeAreaUnit(defaultUnit),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [holdTarget, setHoldTarget] = useState<{
    assetType: "plot" | "parcel";
    assetId: string;
    unitLabel: string;
  } | null>(null);
  const [extendTarget, setExtendTarget] = useState<{
    holdId: string;
    unitLabel: string;
  } | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<{
    holdId: string;
    unitLabel: string;
  } | null>(null);
  const [reraOpen, setReraOpen] = useState(false);
  const [editPricePlot, setEditPricePlot] = useState<{
    id: string;
    plotNumber: string;
    pricePerSqft: number;
  } | null>(null);
  const [bookingPreset, setBookingPreset] =
    useState<BookingWizardAssetPreset | null>(null);
  const [costSheetUnit, setCostSheetUnit] = useState<{
    assetType: "plot" | "parcel";
    assetId: string;
    projectId: string;
    label: string;
    areaSqft: number;
    basicCostInr: number;
  } | null>(null);
  const [shareWhatsappTarget, setShareWhatsappTarget] = useState<{
    plotLabel: string;
    heldLeadId?: string | null;
    heldLeadName?: string | null;
  } | null>(null);

  const boardQuery = useProjectDetailQuery(projectId, filters);
  const { refetch } = boardQuery;
  const handleHoldExpired = useCallback(() => {
    void refetch();
  }, [refetch]);

  const data = boardQuery.data;

  const selectedUnit = useMemo(() => {
    if (!data) return null;
    if (data.project.projectType === "plotted_layout") {
      const hit =
        data.plots.find((p) => p.id === selectedId) ?? data.plots[0] ?? null;
      return hit ? ({ kind: "plot", data: hit } as const) : null;
    }
    const hit =
      data.parcels.find((p) => p.id === selectedId) ?? data.parcels[0] ?? null;
    return hit ? ({ kind: "parcel", data: hit } as const) : null;
  }, [data, selectedId]);

  if (boardQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-14 w-full" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Skeleton className="h-96 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  if (boardQuery.isError || !data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
        <div className="font-medium text-destructive">
          Unable to load project board
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => void boardQuery.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }

  const proj = data.project;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Projects
            </Link>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
              {proj.name}
            </h1>
            <Badge
              variant={proj.reraStatus === "registered" ? "success" : "outline"}
            >
              <ShieldCheck className="h-3 w-3" />
              {proj.reraStatus === "registered"
                ? `RERA: ${proj.reraNumber}`
                : proj.reraDeclaration ?? "Not applicable (as declared by company)"}
            </Badge>
            {isOwnerAdmin && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setReraOpen(true)}
                className="h-7 gap-1 px-2 text-xs"
              >
                <Edit3 className="h-3 w-3" />
                Edit RERA
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {proj.locality}, {proj.city} •{" "}
            {formatNumberIN(proj.counts.available)} available /{" "}
            {formatNumberIN(proj.counts.total)} units ({proj.counts.salesProgressPct}% sold/booked) •
            RERA details declared by the company, not legal advice.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Area unit:</span>
          <NativeSelect
            aria-label="Preferred area unit"
            className="h-8 w-28 text-xs"
            value={areaUnit}
            onChange={(e) => setAreaUnit(normalizeAreaUnit(e.target.value))}
          >
            {UNIT_OPTIONS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-7">
        <NativeSelect
          aria-label="Filter by status"
          value={filters.status ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              status: (e.target.value || undefined) as InventoryBoardFilters["status"],
            }))
          }
        >
          <option value="">All statuses</option>
          <option value="available">Available</option>
          <option value="hold">On hold</option>
          <option value="booked">Booked</option>
          <option value="sold">Sold</option>
        </NativeSelect>

        {proj.projectType === "plotted_layout" && (
          <NativeSelect
            aria-label="Filter by facing"
            value={filters.facing ?? ""}
            onChange={(e) =>
              setFilters((p) => ({ ...p, facing: e.target.value || undefined }))
            }
          >
            <option value="">All facings</option>
            {data.facings.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </NativeSelect>
        )}

        <Input
          type="number"
          aria-label="Min sq ft"
          placeholder="Min sq ft"
          value={filters.minSqft ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              minSqft: e.target.value ? Number(e.target.value) : undefined,
            }))
          }
        />
        <Input
          type="number"
          aria-label="Max sq ft"
          placeholder="Max sq ft"
          value={filters.maxSqft ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              maxSqft: e.target.value ? Number(e.target.value) : undefined,
            }))
          }
        />
        <Input
          type="number"
          aria-label="Min total price INR"
          placeholder="Min price (INR)"
          value={filters.minPriceInr ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              minPriceInr: e.target.value ? Number(e.target.value) : undefined,
            }))
          }
        />
        <Input
          type="number"
          aria-label="Max total price INR"
          placeholder="Max price (INR)"
          value={filters.maxPriceInr ?? ""}
          onChange={(e) =>
            setFilters((p) => ({
              ...p,
              maxPriceInr: e.target.value ? Number(e.target.value) : undefined,
            }))
          }
        />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setFilters({})}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {proj.projectType === "plotted_layout" ? (
            <SvgPlotBoard
              plots={data.plots}
              gridCols={data.layout?.gridCols ?? 12}
              gridRows={data.layout?.gridRows ?? 12}
              selectedPlotId={selectedUnit?.data.id ?? null}
              areaUnit={areaUnit}
              onSelectPlot={(plot) => setSelectedId(plot.id)}
            />
          ) : (
            <ParcelCardsGrid
              parcels={data.parcels}
              selectedParcelId={selectedUnit?.data.id ?? null}
              areaUnit={areaUnit}
              serverNow={data.serverNow}
              onSelectParcel={(parcel) => setSelectedId(parcel.id)}
              onHoldExpired={handleHoldExpired}
            />
          )}
        </div>

        <div className="lg:sticky lg:top-20">
          <PlotDetailPanel
            selected={selectedUnit}
            areaUnit={areaUnit}
            serverNow={data.serverNow}
            isOwnerAdmin={isOwnerAdmin}
            canBookUnits={canBookUnits}
            onHoldExpired={handleHoldExpired}
            onOpenHoldDialog={setHoldTarget}
            onOpenBookDialog={(target) =>
              setBookingPreset({ ...target, projectId: proj.id })
            }
            onOpenCostSheetDialog={(target) =>
              setCostSheetUnit({ ...target, projectId: proj.id })
            }
            onOpenShareWhatsappDialog={(target) => setShareWhatsappTarget(target)}
            onOpenReleaseDialog={setReleaseTarget}
            onOpenExtendDialog={setExtendTarget}
            onOpenEditPrice={setEditPricePlot}
          />
        </div>
      </div>

      <ProjectSampleDocsCard projectId={proj.id} />

      <HoldAssetDialog
        target={holdTarget}
        onClose={() => setHoldTarget(null)}
      />
      <ExtendHoldDialog
        hold={extendTarget}
        onClose={() => setExtendTarget(null)}
      />
      <ReleaseHoldDialog
        hold={releaseTarget}
        onClose={() => setReleaseTarget(null)}
      />
      <EditReraDialog
        open={reraOpen}
        onOpenChange={setReraOpen}
        project={proj}
      />
      <EditPlotPriceDialog
        plot={editPricePlot}
        onClose={() => setEditPricePlot(null)}
      />
      <BookingWizardDialog
        open={Boolean(bookingPreset)}
        onClose={() => setBookingPreset(null)}
        userRole={userRole}
        assetPreset={bookingPreset}
        onBooked={() => {
          setBookingPreset(null);
          void refetch();
        }}
      />
      <CostSheetDialog
        open={Boolean(costSheetUnit)}
        onClose={() => setCostSheetUnit(null)}
        defaultAsset={costSheetUnit}
        defaultAreaUnit={areaUnit}
      />
      <ShareWhatsappDialog
        open={Boolean(shareWhatsappTarget)}
        onOpenChange={(o) => !o && setShareWhatsappTarget(null)}
        defaultLeadId={shareWhatsappTarget?.heldLeadId ?? undefined}
        defaultLeadName={shareWhatsappTarget?.heldLeadName ?? undefined}
        projectId={proj.id}
        plotLabel={shareWhatsappTarget?.plotLabel}
      />
    </div>
  );
}
