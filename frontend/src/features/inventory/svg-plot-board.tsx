"use client";

import { memo, useMemo, useRef } from "react";
import type { PlotItem } from "@/lib/api-client";
import { formatAreaInUnit, type AreaUnit } from "@/lib/units";

interface SvgPlotBoardProps {
  plots: PlotItem[];
  gridCols: number;
  gridRows: number;
  selectedPlotId: string | null;
  areaUnit: AreaUnit;
  onSelectPlot: (plot: PlotItem) => void;
}

const CELL_W = 64;
const CELL_H = 54;
const GAP = 8;
const PAD = 14;

const STATUS_STYLE: Record<
  PlotItem["status"],
  {
    fill: string;
    stroke: string;
    text: string;
    code: string;
    label: string;
  }
> = {
  available: {
    fill: "#ecfdf5",
    stroke: "#059669",
    text: "#065f46",
    code: "A",
    label: "Available",
  },
  hold: {
    fill: "url(#plot-pattern-hold)",
    stroke: "#d97706",
    text: "#92400e",
    code: "H",
    label: "On hold",
  },
  booked: {
    fill: "url(#plot-pattern-booked)",
    stroke: "#b45309",
    text: "#78350f",
    code: "B",
    label: "Booked",
  },
  sold: {
    fill: "url(#plot-pattern-sold)",
    stroke: "#475569",
    text: "#1e293b",
    code: "S",
    label: "Sold",
  },
};

const PlotCell = memo(function PlotCell({
  plot,
  selected,
  areaUnit,
  registerRef,
  onSelect,
  onArrowNav,
}: {
  plot: PlotItem;
  selected: boolean;
  areaUnit: AreaUnit;
  registerRef: (id: string, el: SVGGElement | null) => void;
  onSelect: (plot: PlotItem) => void;
  onArrowNav: (plot: PlotItem, key: string) => void;
}) {
  const x = PAD + plot.boardCol * (CELL_W + GAP);
  const y = PAD + plot.boardRow * (CELL_H + GAP);
  const st = STATUS_STYLE[plot.status];
  const aria = `Plot ${plot.plotNumber}, ${formatAreaInUnit(plot.areaSqft, areaUnit)}, ${plot.facing}, status ${st.label}`;

  return (
    <g
      ref={(el) => registerRef(plot.id, el)}
      role="button"
      tabIndex={0}
      aria-label={aria}
      aria-pressed={selected}
      data-testid={`plot-node-${plot.plotNumber}`}
      onClick={() => onSelect(plot)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(plot);
        } else if (
          e.key === "ArrowRight" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowUp" ||
          e.key === "ArrowDown"
        ) {
          e.preventDefault();
          onArrowNav(plot, e.key);
        }
      }}
      className="cursor-pointer focus:outline-none"
    >
      <rect
        x={x}
        y={y}
        width={CELL_W}
        height={CELL_H}
        rx={6}
        fill={st.fill}
        stroke={selected ? "#111827" : st.stroke}
        strokeWidth={selected ? 2.5 : 1.5}
      />
      {selected && (
        <rect
          x={x - 2.5}
          y={y - 2.5}
          width={CELL_W + 5}
          height={CELL_H + 5}
          rx={8}
          fill="none"
          stroke="#b8860b"
          strokeWidth={1.8}
          strokeDasharray="3 2"
        />
      )}
      <text
        x={x + 6}
        y={y + 16}
        fontSize={10.5}
        fontWeight={700}
        fill={st.text}
      >
        {plot.plotNumber}
      </text>
      <text x={x + 6} y={y + 30} fontSize={9} fill={st.text}>
        {Math.round(plot.areaSqft)} sf
      </text>
      <rect
        x={x + CELL_W - 20}
        y={y + 5}
        width={15}
        height={13}
        rx={3}
        fill={st.stroke}
      />
      <text
        x={x + CELL_W - 12.5}
        y={y + 14.5}
        textAnchor="middle"
        fontSize={8.5}
        fontWeight={700}
        fill="#ffffff"
      >
        {st.code}
      </text>
      {plot.isCorner && (
        <text x={x + 6} y={y + 44} fontSize={8} fontWeight={600} fill="#b45309">
          Corner
        </text>
      )}
    </g>
  );
});

export function SvgPlotBoard({
  plots,
  gridCols,
  gridRows,
  selectedPlotId,
  areaUnit,
  onSelectPlot,
}: SvgPlotBoardProps) {
  const nodeRefs = useRef<Map<string, SVGGElement>>(new Map());

  const maxRow = useMemo(
    () => Math.max(gridRows, ...plots.map((p) => p.boardRow + 1), 1),
    [gridRows, plots],
  );
  const maxCol = useMemo(
    () => Math.max(gridCols, ...plots.map((p) => p.boardCol + 1), 1),
    [gridCols, plots],
  );

  const svgWidth = PAD * 2 + maxCol * CELL_W + (maxCol - 1) * GAP;
  const svgHeight = PAD * 2 + maxRow * CELL_H + (maxRow - 1) * GAP;

  const registerRef = (id: string, el: SVGGElement | null) => {
    if (el) nodeRefs.current.set(id, el);
    else nodeRefs.current.delete(id);
  };

  const handleArrowNav = (current: PlotItem, key: string) => {
    const idx = plots.findIndex((p) => p.id === current.id);
    if (idx === -1) return;
    let next: PlotItem | undefined;
    if (key === "ArrowRight") {
      next = plots[Math.min(plots.length - 1, idx + 1)];
    } else if (key === "ArrowLeft") {
      next = plots[Math.max(0, idx - 1)];
    } else if (key === "ArrowDown") {
      next =
        plots.find(
          (p) => p.boardRow > current.boardRow && p.boardCol === current.boardCol,
        ) ?? plots[Math.min(plots.length - 1, idx + maxCol)];
    } else if (key === "ArrowUp") {
      next =
        [...plots]
          .reverse()
          .find(
            (p) => p.boardRow < current.boardRow && p.boardCol === current.boardCol,
          ) ?? plots[Math.max(0, idx - maxCol)];
    }
    if (next) {
      nodeRefs.current.get(next.id)?.focus();
      onSelectPlot(next);
    }
  };

  if (plots.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
        No plots match these filters.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-border bg-card px-3 py-2 text-xs">
        <span className="font-semibold text-muted-foreground">Legend:</span>
        {(Object.entries(STATUS_STYLE) as Array<[PlotItem["status"], (typeof STATUS_STYLE)["available"]]>).map(
          ([key, st]) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded border text-[9px] font-bold text-white"
                style={{ backgroundColor: st.stroke, borderColor: st.stroke }}
              >
                {st.code}
              </span>
              <span className="text-foreground">{st.label}</span>
            </span>
          ),
        )}
        <span className="ml-auto text-[11px] text-muted-foreground">
          Use Tab / Arrow keys + Enter to inspect a plot
        </span>
      </div>

      <div className="overflow-auto rounded-lg border border-border bg-card p-3">
        <svg
          role="grid"
          aria-label="Master plan interactive plot board"
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block max-w-none"
        >
          <defs>
            <pattern
              id="plot-pattern-hold"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#fffbeb" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#f59e0b" strokeWidth="2" />
            </pattern>
            <pattern
              id="plot-pattern-booked"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#fef3c7" />
              <circle cx="3" cy="3" r="1.2" fill="#b45309" />
            </pattern>
            <pattern
              id="plot-pattern-sold"
              width="6"
              height="6"
              patternTransform="rotate(-45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#e2e8f0" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" strokeWidth="1.5" />
            </pattern>
          </defs>

          {plots.map((plot) => (
            <PlotCell
              key={plot.id}
              plot={plot}
              selected={plot.id === selectedPlotId}
              areaUnit={areaUnit}
              registerRef={registerRef}
              onSelect={onSelectPlot}
              onArrowNav={handleArrowNav}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
