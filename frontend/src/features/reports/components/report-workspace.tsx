"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Report = {
  preset: string;
  title: string;
  columns: string[];
  rows: Array<Record<string, string | number | boolean | null>>;
  sampleData: boolean;
};

const presets = [
  ["marketing_roi", "Marketing ROI"],
  ["funnel", "Funnel Conversion"],
  ["agent_performance", "Agent Performance"],
  ["response_times", "Response Times"],
  ["lost_reasons", "Lost Reasons"],
  ["source_quality", "Source Quality"],
  ["plot_velocity", "Plot Sales Velocity"],
  ["locality_demand", "Locality Demand"],
] as const;

export function ReportWorkspace({ report, role }: { report: Report; role: string }) {
  const selected = report.preset;
  const [busy, setBusy] = useState(false);

  const allowed = role === "marketing"
    ? ["marketing_roi", "funnel", "source_quality", "locality_demand"]
    : role === "agent"
      ? ["agent_performance", "response_times", "lost_reasons", "source_quality", "locality_demand"]
      : presets.map(([value]) => value);

  async function exportCsv() {
    setBusy(true);
    try {
      const response = await fetch("/api/reports/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: selected }),
      });
      if (!response.ok) throw new Error("Export is not permitted");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selected}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {presets.map(([value, label]) => (
          allowed.includes(value) ? (
            <Button key={value} variant={selected === value ? "default" : "outline"} size="sm" asChild>
              <a href={`/reports?preset=${value}`}>{label}</a>
            </Button>
          ) : null
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between">
          <div>
            <CardTitle>{report.title}</CardTitle>
            <CardDescription>Role-scoped aggregate report</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {report.sampleData && <Badge variant="outline">Sample data</Badge>}
            {role !== "agent" && (
              <Button size="sm" variant="outline" onClick={exportCsv} disabled={busy}>
                <Download className="mr-2 h-4 w-4" /> Export CSV
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {report.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No report rows for this selection.</p>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-muted-foreground">
                {report.columns.map((column) => <th key={column} className="px-2 py-2 text-left first:pl-0">{column.replaceAll("_", " ")}</th>)}
              </tr></thead>
              <tbody>{report.rows.map((row, index) => (
                <tr key={index} className="border-t border-border">
                  {report.columns.map((column) => <td key={column} className="px-2 py-2 first:pl-0 tabular-nums">{row[column] === null || row[column] === undefined ? "—" : String(row[column])}</td>)}
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
