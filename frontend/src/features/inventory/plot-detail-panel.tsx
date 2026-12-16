"use client";

import { Clock, Compass, Edit3, FileText, Lock, MessageSquareShare, ReceiptIndianRupee, Unlock } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ParcelItem, PlotItem } from "@/lib/api-client";
import { formatIndianCompact, formatINR, formatNumberIN } from "@/lib/format";
import {
  formatAcresAndGuntas,
  formatAreaInUnit,
  useHoldCountdown,
  type AreaUnit,
} from "@/lib/units";

type SelectedUnit =
  | { kind: "plot"; data: PlotItem }
  | { kind: "parcel"; data: ParcelItem };

interface PlotDetailPanelProps {
  selected: SelectedUnit | null;
  areaUnit: AreaUnit;
  serverNow: string;
  isOwnerAdmin: boolean;
  canBookUnits?: boolean;
  onHoldExpired: () => void;
  onOpenHoldDialog: (target: {
    assetType: "plot" | "parcel";
    assetId: string;
    unitLabel: string;
  }) => void;
  onOpenBookDialog?: (target: {
    assetType: "plot" | "parcel";
    assetId: string;
    label: string;
    basePriceInr: number;
    heldLeadId?: string | null;
    heldLeadName?: string | null;
  }) => void;
  onOpenCostSheetDialog?: (target: {
    assetType: "plot" | "parcel";
    assetId: string;
    label: string;
    areaSqft: number;
    basicCostInr: number;
  }) => void;
  onOpenShareWhatsappDialog?: (target: {
    plotLabel: string;
    heldLeadId?: string | null;
    heldLeadName?: string | null;
  }) => void;
  onOpenReleaseDialog: (hold: { holdId: string; unitLabel: string }) => void;
  onOpenExtendDialog: (hold: { holdId: string; unitLabel: string }) => void;
  onOpenEditPrice: (plot: {
    id: string;
    plotNumber: string;
    pricePerSqft: number;
  }) => void;
}

export function PlotDetailPanel({
  selected,
  areaUnit,
  serverNow,
  isOwnerAdmin,
  canBookUnits = false,
  onHoldExpired,
  onOpenHoldDialog,
  onOpenBookDialog,
  onOpenCostSheetDialog,
  onOpenShareWhatsappDialog,
  onOpenReleaseDialog,
  onOpenExtendDialog,
  onOpenEditPrice,
}: PlotDetailPanelProps) {
  const unitData = selected?.data;
  const countdown = useHoldCountdown(
    unitData?.status === "hold" ? unitData.holdExpiresAt : null,
    serverNow,
    onHoldExpired,
  );

  if (!selected) {
    return (
      <Card className="p-5 text-center text-xs text-muted-foreground">
        Select any plot or parcel on the board to view exact dimensions, pricing,
        and hold controls.
      </Card>
    );
  }

  const isPlot = selected.kind === "plot";
  const label = isPlot
    ? `Plot ${selected.data.plotNumber}`
    : `Parcel ${selected.data.parcelCode}`;
  const d = selected.data;

  const badgeVariant =
    d.status === "available"
      ? "success"
      : d.status === "hold"
        ? "warning"
        : d.status === "booked"
          ? "accent"
          : "secondary";

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground">
            {label}
          </h3>
          <div className="text-xs text-muted-foreground">
            {isPlot
              ? `${selected.data.dimensionsLabel ?? "Standard"}${selected.data.isCorner ? " • Corner plot" : ""}`
              : `Survey ${selected.data.surveyNumber}`}
          </div>
        </div>
        <Badge variant={badgeVariant} className="capitalize">
          {d.status}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-3 border-y border-border py-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Area</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {isPlot
              ? formatAreaInUnit(d.areaSqft, areaUnit)
              : formatAcresAndGuntas(d.areaSqft)}
          </dd>
          {isPlot && areaUnit !== "sqft" && (
            <div className="text-[11px] text-muted-foreground">
              {formatNumberIN(Math.round(d.areaSqft))} sq ft
            </div>
          )}
        </div>

        <div>
          <dt className="text-muted-foreground">
            {isPlot ? "Facing" : "Road access"}
          </dt>
          <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-foreground">
            {isPlot ? (
              <>
                <Compass className="h-3.5 w-3.5 text-muted-foreground" />
                {selected.data.facing}
              </>
            ) : (
              selected.data.roadAccess ?? "Estate Road"
            )}
          </dd>
        </div>

        <div>
          <dt className="text-muted-foreground">Rate per sq ft</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-foreground">
            <span>{formatINR(d.pricePerSqft)}</span>
            {isPlot &&
              isOwnerAdmin &&
              d.status !== "booked" &&
              d.status !== "sold" && (
                <button
                  type="button"
                  aria-label={`Edit price for ${label}`}
                  onClick={() =>
                    onOpenEditPrice({
                      id: selected.data.id,
                      plotNumber: selected.data.plotNumber,
                      pricePerSqft: selected.data.pricePerSqft,
                    })
                  }
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Edit3 className="h-3 w-3" />
                </button>
              )}
          </dd>
        </div>

        <div>
          <dt className="text-muted-foreground">Total price</dt>
          <dd className="mt-0.5 font-mono font-semibold text-foreground">
            {formatINR(d.totalPriceInr)}
          </dd>
          <div className="font-mono text-[11px] text-muted-foreground">
            {formatIndianCompact(d.totalPriceInr)}
          </div>
        </div>
      </dl>

      {d.status === "hold" && (
        <div className="space-y-1.5 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
          <div className="flex items-center justify-between font-medium text-foreground">
            <span>{d.holdDisplayLabel ?? "Held"}</span>
            {d.holdExpiresAt && (
              <span className="inline-flex items-center gap-1 font-mono text-warning">
                <Clock className="h-3.5 w-3.5" />
                {countdown.formatted}
              </span>
            )}
          </div>
          {d.heldByName && (
            <div className="text-muted-foreground">
              Held by {d.heldByName}
            </div>
          )}
          {d.holdLeadId && (
            <div>
              <Link
                href={`/leads/${d.holdLeadId}`}
                className="font-medium text-primary hover:underline"
              >
                Open lead record →
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {d.status === "available" && (
          <Button
            type="button"
            className="w-full"
            onClick={() =>
              onOpenHoldDialog({
                assetType: selected.kind,
                assetId: d.id,
                unitLabel: label,
              })
            }
          >
            <Lock className="h-4 w-4" />
            Place Hold (48h)
          </Button>
        )}

        {d.status === "hold" && d.holdId && (
          <>
            {d.canExtendHold && (
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() =>
                  onOpenExtendDialog({
                    holdId: d.holdId!,
                    unitLabel: label,
                  })
                }
              >
                <Clock className="h-4 w-4" />
                Extend hold
              </Button>
            )}
            {d.canReleaseHold && (
              <Button
                type="button"
                variant="destructive"
                className="flex-1"
                onClick={() =>
                  onOpenReleaseDialog({
                    holdId: d.holdId!,
                    unitLabel: label,
                  })
                }
              >
                <Unlock className="h-4 w-4" />
                Release hold
              </Button>
            )}
          </>
        )}

        {canBookUnits &&
          onOpenBookDialog &&
          (d.status === "available" || (d.status === "hold" && d.holdLeadId)) && (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() =>
                onOpenBookDialog({
                  assetType: selected.kind,
                  assetId: d.id,
                  label,
                  basePriceInr: d.totalPriceInr,
                  heldLeadId: d.status === "hold" ? d.holdLeadId : null,
                  heldLeadName: d.status === "hold" ? d.holdLeadName : null,
                })
              }
            >
              <ReceiptIndianRupee className="h-4 w-4" />
              {d.status === "hold" ? "Convert hold to booking" : "Book this unit"}
            </Button>
          )}

        {onOpenCostSheetDialog && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() =>
              onOpenCostSheetDialog({
                assetType: selected.kind,
                assetId: d.id,
                label,
                areaSqft: d.areaSqft,
                basicCostInr: d.totalPriceInr,
              })
            }
          >
            <FileText className="h-4 w-4" />
            Generate cost sheet
          </Button>
        )}

        {onOpenShareWhatsappDialog && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            data-testid="plot-share-wa-btn"
            onClick={() =>
              onOpenShareWhatsappDialog({
                plotLabel: label,
                heldLeadId: d.status === "hold" ? d.holdLeadId : null,
                heldLeadName: d.status === "hold" ? d.holdLeadName : null,
              })
            }
          >
            <MessageSquareShare className="h-4 w-4" />
            Share on WhatsApp
          </Button>
        )}
      </div>
    </Card>
  );
}
