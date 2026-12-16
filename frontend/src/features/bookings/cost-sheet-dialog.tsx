"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Plus, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/textarea";
import { useProjectDetailQuery, useProjectsListQuery } from "@/features/inventory/queries";
import { useLeadsListQuery } from "@/features/leads/queries";
import { formatINR } from "@/lib/format";
import { UNIT_OPTIONS, formatAreaInUnit, type AreaUnit } from "@/lib/units";
import { bookingsKeys, fetchCostSheetPdfBlob } from "./queries";

interface CostSheetDialogProps {
  open: boolean;
  onClose: () => void;
  defaultAsset?: {
    assetType: "plot" | "parcel";
    assetId: string;
    projectId: string;
    label: string;
    areaSqft: number;
    basicCostInr: number;
  } | null;
  defaultLeadId?: string | null;
  defaultLeadName?: string | null;
  defaultAreaUnit?: AreaUnit;
}

interface ChargeRow {
  label: string;
  amountInr: string;
}

export function CostSheetDialog(props: CostSheetDialogProps) {
  const { open, onClose } = props;
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        {open ? <CostSheetDialogBody {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CostSheetDialogBody({
  open,
  onClose,
  defaultAsset,
  defaultLeadId,
  defaultLeadName,
  defaultAreaUnit = "sqft",
}: CostSheetDialogProps) {
  const qc = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState(
    defaultAsset?.projectId ?? "",
  );
  const [selectedAssetKey, setSelectedAssetKey] = useState(
    defaultAsset ? `${defaultAsset.assetType}:${defaultAsset.assetId}` : "",
  );
  const [leadId, setLeadId] = useState(defaultLeadId ?? "");
  const [areaUnit, setAreaUnit] = useState<AreaUnit>(defaultAreaUnit);
  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState("cost-sheet.pdf");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const projectsQuery = useProjectsListQuery();
  const boardQuery = useProjectDetailQuery(
    selectedProjectId || defaultAsset?.projectId || "",
    {},
    open && !defaultAsset && Boolean(selectedProjectId),
  );
  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 50,
    sortBy: "createdAt",
    sortDir: "desc",
  });

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const resolvedUnit = (() => {
    if (defaultAsset) {
      return {
        assetType: defaultAsset.assetType,
        assetId: defaultAsset.assetId,
        label: defaultAsset.label,
        areaSqft: defaultAsset.areaSqft,
        basicCostInr: defaultAsset.basicCostInr,
      };
    }
    const [kind, id] = selectedAssetKey.split(":");
    if (!id || !boardQuery.data) return null;
    if (kind === "plot") {
      const p = boardQuery.data.plots.find((x) => x.id === id);
      return p
        ? {
            assetType: "plot" as const,
            assetId: p.id,
            label: `Plot ${p.plotNumber}`,
            areaSqft: p.areaSqft,
            basicCostInr: p.totalPriceInr,
          }
        : null;
    }
    const pr = boardQuery.data.parcels.find((x) => x.id === id);
    return pr
      ? {
          assetType: "parcel" as const,
          assetId: pr.id,
          label: `Parcel ${pr.parcelCode}`,
          areaSqft: pr.areaSqft,
          basicCostInr: pr.totalPriceInr,
        }
      : null;
  })();

  const parsedCharges = charges
    .map((c) => ({
      label: c.label.trim(),
      amountInr: Math.max(0, Math.round(Number(c.amountInr) || 0)),
    }))
    .filter((c) => c.label.length > 0);

  const otherChargesTotal = parsedCharges.reduce((s, c) => s + c.amountInr, 0);
  const grandTotal = (resolvedUnit?.basicCostInr ?? 0) + otherChargesTotal;

  const generatePdf = async (download: boolean) => {
    if (!resolvedUnit) {
      setErrorMsg("Select a plot or parcel first.");
      return;
    }
    if (!leadId) {
      setErrorMsg("Select a lead before generating the cost sheet.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetchCostSheetPdfBlob(
        {
          assetType: resolvedUnit.assetType,
          assetId: resolvedUnit.assetId,
          leadId,
          areaUnit,
          otherCharges: parsedCharges,
        },
        download,
      );
      void qc.invalidateQueries({ queryKey: bookingsKeys.leadDocs(leadId) });

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const nextUrl = URL.createObjectURL(res.blob);
      setPreviewUrl(nextUrl);
      setPreviewFilename(res.filename);

      if (download) {
        const a = document.createElement("a");
        a.href = nextUrl;
        a.download = res.filename;
        a.click();
      }
      toast.success("Cost sheet PDF generated");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to generate Cost Sheet PDF";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogTitle className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-primary" />
          Generate Cost Sheet PDF
        </DialogTitle>
        <DialogDescription>
          Indicative estimate only, subject to change. Generated server-side as a
          PDF with no personal contact details or on-disk storage.
        </DialogDescription>

        <div className="mt-4 space-y-4">
          {!defaultAsset && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cs-project">Project</Label>
                <NativeSelect
                  id="cs-project"
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setSelectedAssetKey("");
                  }}
                >
                  <option value="">Select project...</option>
                  {(projectsQuery.data?.items ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cs-unit">Plot / Parcel</Label>
                <NativeSelect
                  id="cs-unit"
                  value={selectedAssetKey}
                  disabled={!selectedProjectId}
                  onChange={(e) => setSelectedAssetKey(e.target.value)}
                >
                  <option value="">Select unit...</option>
                  {(boardQuery.data?.plots ?? []).map((pl) => (
                    <option key={pl.id} value={`plot:${pl.id}`}>
                      Plot {pl.plotNumber} ({pl.areaSqft} sq ft) —{" "}
                      {formatINR(pl.totalPriceInr)}
                    </option>
                  ))}
                  {(boardQuery.data?.parcels ?? []).map((pr) => (
                    <option key={pr.id} value={`parcel:${pr.id}`}>
                      Parcel {pr.parcelCode} — {formatINR(pr.totalPriceInr)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="cs-lead">Prepared for Lead</Label>
              {defaultLeadId ? (
                <Input
                  id="cs-lead"
                  value={defaultLeadName ?? defaultLeadId}
                  readOnly
                  className="bg-muted"
                />
              ) : (
                <NativeSelect
                  id="cs-lead"
                  value={leadId}
                  onChange={(e) => setLeadId(e.target.value)}
                >
                  <option value="">Select accessible lead...</option>
                  {(leadsQuery.data?.items ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.fullName ?? "Lead"} — {l.stage}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="cs-unit-pref">Display area unit</Label>
              <NativeSelect
                id="cs-unit-pref"
                value={areaUnit}
                onChange={(e) => setAreaUnit(e.target.value as AreaUnit)}
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {resolvedUnit && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <div>
                <span className="font-semibold text-foreground">
                  {resolvedUnit.label}
                </span>{" "}
                • {formatAreaInUnit(resolvedUnit.areaSqft, areaUnit)} (
                {Math.round(resolvedUnit.areaSqft)} sq ft)
              </div>
              <div className="font-mono font-semibold text-foreground">
                Basic Cost: {formatINR(resolvedUnit.basicCostInr)}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Other Charges (optional, max 10 lines)</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={charges.length >= 10}
                onClick={() =>
                  setCharges((prev) => [...prev, { label: "", amountInr: "" }])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add line
              </Button>
            </div>
            {charges.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No extra charges added (basic unit cost only).
              </p>
            ) : (
              <div className="space-y-2">
                {charges.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      placeholder="Charge label (e.g. Clubhouse Corpus)"
                      maxLength={80}
                      value={c.label}
                      onChange={(e) =>
                        setCharges((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, label: e.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min={0}
                      className="w-36 font-mono"
                      placeholder="Amount ₹"
                      value={c.amountInr}
                      onChange={(e) =>
                        setCharges((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, amountInr: e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove charge ${idx + 1}`}
                      onClick={() =>
                        setCharges((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                      }
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {resolvedUnit && (
            <div className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm font-semibold">
              <span>Total Indicative Cost</span>
              <span className="font-mono text-primary">
                {formatINR(grandTotal)}
              </span>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void generatePdf(false)}
            >
              <FileText className="h-4 w-4" />
              {busy ? "Rendering..." : "Preview PDF"}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void generatePdf(true)}
            >
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
          </div>

          {previewUrl && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Live Preview — {previewFilename}</span>
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  Open in new tab
                </a>
              </div>
              <iframe
                title="Cost Sheet PDF Preview"
                src={previewUrl}
                className="h-96 w-full rounded border border-border bg-white"
              />
            </div>
          )}
        </div>
    </>
  );
}
