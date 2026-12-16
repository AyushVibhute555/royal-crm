"use client";

import { useEffect, useRef, useState } from "react";

export const AREA_UNITS = [
  "sqft",
  "sqyd",
  "sqm",
  "gunta",
  "cent",
  "acre",
] as const;

export type AreaUnit = (typeof AREA_UNITS)[number];

export const SQFT_PER_UNIT: Record<AreaUnit, number> = {
  sqft: 1,
  sqyd: 9,
  sqm: 10.7639,
  gunta: 1_089,
  cent: 435.6,
  acre: 43_560,
};

export const UNIT_OPTIONS: Array<{ value: AreaUnit; label: string }> = [
  { value: "sqft", label: "sq ft" },
  { value: "sqyd", label: "sq yd" },
  { value: "sqm", label: "sq m" },
  { value: "gunta", label: "Guntas" },
  { value: "cent", label: "Cents" },
  { value: "acre", label: "Acres" },
];

export function normalizeAreaUnit(raw: string | null | undefined): AreaUnit {
  if (raw && (AREA_UNITS as readonly string[]).includes(raw)) {
    return raw as AreaUnit;
  }
  return "sqft";
}

export function formatAreaInUnit(areaSqft: number, unit: AreaUnit): string {
  const factor = SQFT_PER_UNIT[unit];
  const converted = areaSqft / factor;
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: unit === "sqft" ? 0 : 2,
  }).format(unit === "sqft" ? Math.round(converted) : converted);
  const label = UNIT_OPTIONS.find((u) => u.value === unit)?.label ?? unit;
  return `${formatted} ${label.toLowerCase()}`;
}

export function formatAcresAndGuntas(areaSqft: number): string {
  const totalGuntas = Math.round(areaSqft / SQFT_PER_UNIT.gunta);
  const acres = Math.floor(totalGuntas / 40);
  const guntas = totalGuntas % 40;
  if (acres > 0 && guntas > 0) {
    return `${acres} ac ${guntas} guntas`;
  }
  if (acres > 0) {
    return `${acres} ${acres === 1 ? "acre" : "acres"}`;
  }
  return `${guntas} ${guntas === 1 ? "gunta" : "guntas"}`;
}

export function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return "Expired";
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

/**
 * Computes live countdown synchronized via server clock offset and invokes
 * `onExpired()` once when remaining time reaches zero so parent queries refetch.
 */
export function useHoldCountdown(
  expiresAtIso: string | null | undefined,
  serverNowIso: string | null | undefined,
  onExpired?: () => void,
) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (!expiresAtIso) return 0;
    const exp = Date.parse(expiresAtIso);
    const srv = serverNowIso ? Date.parse(serverNowIso) : Date.now();
    return Number.isNaN(exp) || Number.isNaN(srv) ? 0 : Math.max(0, exp - srv);
  });
  const firedRef = useRef<string | null>(null);
  const onExpiredRef = useRef(onExpired);
  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    if (!expiresAtIso) return;
    const exp = Date.parse(expiresAtIso);
    if (Number.isNaN(exp)) return;
    const srvParsed = serverNowIso ? Date.parse(serverNowIso) : NaN;
    const offsetMs = Number.isNaN(srvParsed) ? 0 : srvParsed - Date.now();

    const update = () => {
      const next = Math.max(0, exp - (Date.now() + offsetMs));
      setRemainingMs(next);
      if (next <= 0 && firedRef.current !== expiresAtIso) {
        firedRef.current = expiresAtIso;
        onExpiredRef.current?.();
      }
    };

    const boot = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    return () => {
      clearTimeout(boot);
      clearInterval(interval);
    };
  }, [expiresAtIso, serverNowIso]);

  return {
    remainingMs,
    expired: Boolean(expiresAtIso) && remainingMs <= 0,
    formatted: expiresAtIso ? formatRemainingDuration(remainingMs) : "",
  };
}
