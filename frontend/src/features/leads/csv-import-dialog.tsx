"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/textarea";
import type { CsvConfirmResponse, CsvPreviewResponse } from "@/lib/api-client";
import { formatNumberIN } from "@/lib/format";
import { useQueryClient } from "@tanstack/react-query";
import { leadsKeys } from "./queries";

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CRM_MAPPING_FIELDS = [
  { key: "fullName", label: "Full name *" },
  { key: "phone", label: "Mobile / Phone" },
  { key: "email", label: "Email" },
  { key: "locality", label: "Locality" },
  { key: "projectName", label: "Project" },
  { key: "budgetMinInr", label: "Min Budget (INR)" },
  { key: "budgetMaxInr", label: "Max Budget (INR)" },
  { key: "preferredLanguage", label: "Language" },
  { key: "buyerType", label: "Buyer type" },
  { key: "note", label: "Note" },
  { key: "tags", label: "Tags" },
] as const;

const MAX_BYTES = 2 * 1024 * 1024;

export function CsvImportDialog({ open, onOpenChange }: CsvImportDialogProps) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [preview, setPreview] = useState<CsvPreviewResponse | null>(null);
  const [result, setResult] = useState<CsvConfirmResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const resetAll = () => {
    setFile(null);
    setMapping({});
    setPreview(null);
    setResult(null);
  };

  const runPreview = async (
    targetFile: File,
    customMapping?: Record<string, string | null>,
  ) => {
    if (targetFile.size > MAX_BYTES) {
      toast.error("CSV file exceeds the 2 MB limit");
      return;
    }
    setLoadingPreview(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", targetFile);
      if (customMapping) {
        form.append("mapping", JSON.stringify(customMapping));
      }
      const res = await fetch("/api/leads/import/preview", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "CSV preview failed");
      }
      const data = json as CsvPreviewResponse;
      setPreview(data);
      const nextMap: Record<string, string | null> = {};
      for (const f of CRM_MAPPING_FIELDS) {
        nextMap[f.key] = data.mapping[f.key] ?? null;
      }
      setMapping(nextMap);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read CSV");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirm = async () => {
    if (!file) return;
    setConfirming(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("mapping", JSON.stringify(mapping));
      const res = await fetch("/api/leads/import/confirm", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Import failed");
      }
      const data = json as CsvConfirmResponse;
      setResult(data);
      toast.success(`Imported ${formatNumberIN(data.importedCount)} lead(s)`);
      void qc.invalidateQueries({ queryKey: leadsKeys.all });
      void qc.invalidateQueries({ queryKey: ["pipeline"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setConfirming(false);
    }
  };

  const downloadErrorReport = () => {
    if (!result?.errorReportCsv) return;
    const blob = new Blob([result.errorReportCsv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "royal-infra-import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) resetAll();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-primary" />
          Import Leads from CSV
        </DialogTitle>
        <DialogDescription>
          UTF-8 CSV up to 2 MB / 5,000 rows. Excel BOM &amp; delimiters are
          auto-detected; valid rows commit together while invalid or duplicate
          rows appear in a downloadable report.
        </DialogDescription>

        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border bg-muted/20 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <Upload className="h-4 w-4 text-primary" />
              <span>{file ? file.name : "Choose .csv file..."}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Upload CSV file"
                className="sr-only"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) {
                    setFile(chosen);
                    void runPreview(chosen);
                  }
                }}
              />
            </label>

            <a
              href="/api/leads/import/sample"
              download="royal-infra-leads-sample.csv"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              Sample CSV
            </a>
          </div>

          {loadingPreview && (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Validating columns, normalizing Indian phones, and checking
              duplicates...
            </div>
          )}

          {preview && !result && (
            <>
              <div className="space-y-2 rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Column mapping ({formatNumberIN(preview.totalRows)} rows)
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={loadingPreview}
                    onClick={() => file && void runPreview(file, mapping)}
                  >
                    Re-preview mapping
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {CRM_MAPPING_FIELDS.map((field) => (
                    <div key={field.key} className="space-y-1 text-xs">
                      <span className="text-muted-foreground">{field.label}</span>
                      <NativeSelect
                        aria-label={`Map ${field.label}`}
                        className="h-8 text-xs"
                        value={mapping[field.key] ?? ""}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value || null,
                          }))
                        }
                      >
                        <option value="">-- Ignore --</option>
                        {preview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  New: {formatNumberIN(preview.summary.newCount)}
                </Badge>
                <Badge variant="warning">
                  Duplicates skipped: {formatNumberIN(preview.summary.duplicateCount)}
                </Badge>
                <Badge variant="destructive">
                  Invalid: {formatNumberIN(preview.summary.invalidCount)}
                </Badge>
              </div>

              <div className="max-h-56 overflow-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-muted/80">
                    <tr>
                      <th className="px-2.5 py-1.5">Row</th>
                      <th className="px-2.5 py-1.5">Name</th>
                      <th className="px-2.5 py-1.5">Phone (E.164)</th>
                      <th className="px-2.5 py-1.5">Status</th>
                      <th className="px-2.5 py-1.5">Note / Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-2.5 py-1.5 font-mono">{r.rowNumber}</td>
                        <td className="px-2.5 py-1.5">{r.fullName || "—"}</td>
                        <td className="px-2.5 py-1.5 font-mono">
                          {r.phoneE164 ?? r.rawPhone ?? "—"}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <Badge
                            variant={
                              r.status === "new"
                                ? "success"
                                : r.status === "duplicate"
                                  ? "warning"
                                  : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-2.5 py-1.5 text-muted-foreground">
                          {r.reason ?? "Ready"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={confirming || preview.summary.newCount === 0}
                  onClick={() => void handleConfirm()}
                >
                  {confirming
                    ? "Importing..."
                    : `Confirm import (${formatNumberIN(preview.summary.newCount)} new)`}
                </Button>
              </div>
            </>
          )}

          {result && (
            <div className="space-y-3 rounded-md border border-border bg-card p-4 text-sm">
              <div className="font-semibold text-foreground">Import completed</div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="success">
                  Imported: {formatNumberIN(result.importedCount)}
                </Badge>
                <Badge variant="warning">
                  Skipped duplicates: {formatNumberIN(result.duplicateCount)}
                </Badge>
                <Badge variant="destructive">
                  Skipped invalid: {formatNumberIN(result.invalidCount)}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {result.errorReportCsv ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={downloadErrorReport}
                  >
                    <Download className="h-4 w-4" />
                    Download error report (.csv)
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Zero row errors.
                  </span>
                )}
                <Button type="button" onClick={() => onOpenChange(false)}>
                  Done
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
