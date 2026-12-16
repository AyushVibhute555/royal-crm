"use client";

import { Clock, MapPin, Trees } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { ParcelItem } from "@/lib/api-client";
import { formatIndianCompact, formatINR } from "@/lib/format";
import {
  formatAcresAndGuntas,
  formatAreaInUnit,
  useHoldCountdown,
  type AreaUnit,
} from "@/lib/units";

interface ParcelCardProps {
  parcel: ParcelItem;
  selected: boolean;
  areaUnit: AreaUnit;
  serverNow: string;
  onSelect: () => void;
  onHoldExpired: () => void;
}

function ParcelCardItem({
  parcel,
  selected,
  areaUnit,
  serverNow,
  onSelect,
  onHoldExpired,
}: ParcelCardProps) {
  const countdown = useHoldCountdown(
    parcel.status === "hold" ? parcel.holdExpiresAt : null,
    serverNow,
    onHoldExpired,
  );

  const badgeVariant =
    parcel.status === "available"
      ? "success"
      : parcel.status === "hold"
        ? "warning"
        : parcel.status === "booked"
          ? "accent"
          : "secondary";

  return (
    <Card
      role="button"
      tabIndex={0}
      aria-label={`Parcel ${parcel.parcelCode}, ${formatAcresAndGuntas(parcel.areaSqft)}, status ${parcel.status}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        selected
          ? "border-primary ring-1 ring-primary"
          : "hover:border-primary/40"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Trees className="h-4 w-4 text-success" />
            <span>{parcel.parcelCode}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            Survey {parcel.surveyNumber}
          </div>
        </div>
        <Badge variant={badgeVariant} className="capitalize">
          {parcel.status}
        </Badge>
      </div>

      <div className="mt-3 space-y-1 text-xs">
        <div className="font-semibold text-foreground">
          {formatAcresAndGuntas(parcel.areaSqft)}
          {areaUnit !== "acre" && areaUnit !== "gunta" && (
            <span className="ml-1 font-normal text-muted-foreground">
              ({formatAreaInUnit(parcel.areaSqft, areaUnit)})
            </span>
          )}
        </div>
        <div className="font-mono font-medium text-foreground">
          {formatINR(parcel.totalPriceInr)} ({formatIndianCompact(parcel.totalPriceInr)})
        </div>
        {parcel.waterSource && (
          <div className="flex items-center gap-1 text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{parcel.waterSource}</span>
          </div>
        )}
      </div>

      {parcel.status === "hold" && (
        <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-[11px] text-warning">
          <span>{parcel.holdDisplayLabel ?? "Held"}</span>
          {parcel.holdExpiresAt && (
            <span className="inline-flex items-center gap-1 font-mono">
              <Clock className="h-3 w-3" />
              {countdown.formatted}
            </span>
          )}
        </div>
      )}
    </Card>
  );
}

export function ParcelCardsGrid({
  parcels,
  selectedParcelId,
  areaUnit,
  serverNow,
  onSelectParcel,
  onHoldExpired,
}: {
  parcels: ParcelItem[];
  selectedParcelId: string | null;
  areaUnit: AreaUnit;
  serverNow: string;
  onSelectParcel: (parcel: ParcelItem) => void;
  onHoldExpired: () => void;
}) {
  if (parcels.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
        No farm parcels match these filters.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {parcels.map((parcel) => (
        <ParcelCardItem
          key={parcel.id}
          parcel={parcel}
          selected={parcel.id === selectedParcelId}
          areaUnit={areaUnit}
          serverNow={serverNow}
          onSelect={() => onSelectParcel(parcel)}
          onHoldExpired={onHoldExpired}
        />
      ))}
    </div>
  );
}
