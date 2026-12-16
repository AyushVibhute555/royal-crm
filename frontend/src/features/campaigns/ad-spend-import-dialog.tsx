"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AdSpendPreviewResponse } from "@/lib/api-client";
import { formatNumberIN, formatPaiseINR } from "@/lib/format";
import {
  useConfirmAdSpendCsvMutation,
  usePreviewAdSpendCsvMutation,
} from "./queries";

const SAMPLE_SPEND_CSV = [
  "date,campaign_utm_key,creative_name,impressions,clicks,spend_inr",
  "2026-12-15,meta-royal-greens,Airport Corridor Drone Reel,14200,340,5600.50",
  "2026-12-15,google-search-plots,,5100,190,2350.00",
].join("\r\n");

interface AdSpendImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AdSpendImportDialog({
  open,
  onOpenChange,
}: AdSpendImportDialogProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<AdSpendPreviewResponse | null>(null);

  const previewMutation = usePreviewAdSpendCsvMutation();
  const confirmMutation = useConfirmAdSpendCsvMutation();

  const handleClose = (next: boolean) => {
    if (!next) {
      setSelectedFile(null);
      setPreview(null);
    }
    onOpenChange(next);
  };

  const handlePreview = async () => {
    if (!selectedFile) {
      toast.error("Choose a CSV file first");
      return;
    }
    try {
      const res = await previewMutation.mutateAsync(selectedFile);
      setPreview(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV preview failed");
    }
  };

  const handleConfirm = async () => {
    if (!preview || preview.validRows.length === 0) return;
    try {
      const res = await confirmMutation.mutateAsync({
        filename: selectedFile?.name ?? "ad-spend.csv",
        rows: preview.validRows,
      });
      toast.success(`Upserted ${res.upsertedCount} daily ad spend row(s)`);
      handleClose(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    }
  };

  const downloadCsvString = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPreviewPaise =
    preview?.validRows.reduce((acc, r) => acc + r.spendPaise, 0) ?? 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import Ad Spend CSV</DialogTitle>
          <DialogDescription>
            Columns: date (YYYY-MM-DD), campaign_utm_key, optional creative,
            impressions, clicks, spend_inr (up to 2 decimals, stored as integer
            paise). 2 MB limit, idempotent upsert on campaign + creative + date.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3">
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Select ad spend CSV file"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setPreview(null);
              }}
              className="text-xs file:mr-3 file:rounded file:border file:border-border file:bg-card file:px-3 file:py-1 file:text-xs file:font-medium"
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  downloadCsvString("sample-ad-spend.csv", SAMPLE_SPEND_CSV)
                }
              >
                <Download className="h-3.5 w-3.5" />
                Sample CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!selectedFile || previewMutation.isPending}
                onClick={() => void handlePreview()}
              >
                <Upload className="h-3.5 w-3.5" />
                {previewMutation.isPending ? "Validating..." : "Preview & validate"}
              </Button>
            </div>
          </div>

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  Total rows: {formatNumberIN(preview.totalRows)}
                </Badge>
                <Badge variant="success">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Valid: {formatNumberIN(preview.validRowsCount)} (
                  {formatPaiseINR(totalPreviewPaise)})
                </Badge>
                {preview.errorRowsCount > 0 && (
                  <Badge variant="destructive">
                    <AlertCircle className="mr-1 h-3 w-3" />
                    Errors: {formatNumberIN(preview.errorRowsCount)}
                  </Badge>
                )}
              </div>

              {preview.errors.length > 0 && (
                <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-destructive">
                      Skipped rows ({preview.errors.length})
                    </span>
                    {preview.errorCsv && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          downloadCsvString(
                            "ad-spend-errors.csv",
                            preview.errorCsv!,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download error report
                      </Button>
                    )}
                  </div>
                  <ul className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-foreground">
                    {preview.errors.slice(0, 20).map((err, i) => (
                      <li key={i}>
                        Row {err.rowNumber}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => handleClose(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={
              !preview ||
              preview.validRows.length === 0 ||
              confirmMutation.isPending
            }
            onClick={() => void handleConfirm()}
          >
            {confirmMutation.isPending
              ? "Importing..."
              : `Confirm import (${preview?.validRowsCount ?? 0} rows)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
