"use client";

import { useState } from "react";
import { Download, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LeadsFilterState } from "./queries";

interface CsvExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: LeadsFilterState;
}

export function CsvExportDialog({
  open,
  onOpenChange,
  filters,
}: CsvExportDialogProps) {
  const [reason, setReason] = useState("");
  const [includeUnmasked, setIncludeUnmasked] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      toast.error("Please state a brief business reason for this export");
      return;
    }

    setExporting(true);
    try {
      const res = await fetch("/api/leads/export", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reason.trim(),
          includeUnmasked,
          filters: {
            ...(filters.q ? { q: filters.q } : {}),
            ...(filters.stage ? { stage: filters.stage } : {}),
            ...(filters.source ? { source: filters.source } : {}),
            ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
            ...(filters.projectId ? { projectId: filters.projectId } : {}),
            ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
            ...(filters.locality ? { locality: filters.locality } : {}),
            ...(filters.tag ? { tag: filters.tag } : {}),
            ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
            ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
          },
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error?.message ?? "CSV export failed");
      }

      const rowCount = res.headers.get("X-Export-Row-Count") ?? "0";
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `royal-infra-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);

      toast.success(`Exported ${rowCount} lead(s) & logged in Audit Log`);
      setReason("");
      setIncludeUnmasked(false);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-warning" />
          Export Filtered Leads CSV
        </DialogTitle>
        <DialogDescription>
          Restricted to Owner / Admin and capped at 5,000 rows per export.
          Every export records the stated reason, applied filters, and row count
          in the append-only audit log.
        </DialogDescription>

        <form onSubmit={(e) => void handleExport(e)} className="mt-4 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="export-reason">Reason for export *</Label>
            <Textarea
              id="export-reason"
              required
              placeholder="e.g. Monthly board review backup for Devanahalli leads"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              Do not enter personal data in the reason.
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-muted/20 p-3 text-xs">
            <Checkbox
              checked={includeUnmasked}
              onCheckedChange={(checked) => setIncludeUnmasked(Boolean(checked))}
            />
            <div className="space-y-0.5">
              <div className="font-medium text-foreground">
                Include unmasked phone numbers and emails
              </div>
              <div className="text-muted-foreground">
                Off by default. Enabling exposes raw contacts and logs explicit
                PII export in the audit ledger.
              </div>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={exporting}>
              <Download className="h-4 w-4" />
              {exporting ? "Exporting..." : "Download CSV"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
