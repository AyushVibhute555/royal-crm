"use client";

import { useState } from "react";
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
import type { ProjectSummaryItem } from "@/lib/api-client";
import { useLeadsListQuery } from "../leads/queries";
import {
  useCreateHoldMutation,
  useExtendHoldMutation,
  useReleaseHoldMutation,
  useUpdatePlotPriceMutation,
  useUpdateProjectReraMutation,
} from "./queries";

export function HoldAssetDialog({
  target,
  onClose,
}: {
  target: { assetType: "plot" | "parcel"; assetId: string; unitLabel: string } | null;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 20,
    q: search.trim() || undefined,
    sortBy: "lastActivityAt",
    sortDir: "desc",
  });
  const createHold = useCreateHoldMutation();

  const candidates = (leadsQuery.data?.items ?? []).filter(
    (l) => l.stage !== "lost" && l.stage !== "booked",
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !selectedLeadId) {
      toast.error("Select an eligible buyer lead first");
      return;
    }
    try {
      await createHold.mutateAsync({
        assetType: target.assetType,
        assetId: target.assetId,
        leadId: selectedLeadId,
      });
      toast.success(`Placed hold on ${target.unitLabel}`);
      setSelectedLeadId("");
      setSearch("");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not place hold");
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Place Hold — {target?.unitLabel}</DialogTitle>
        <DialogDescription>
          Default hold duration is 48 hours. Only your accessible active leads
          appear below (Lost and Booked leads cannot be held).
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="hold-lead-search">Search buyer lead</Label>
            <Input
              id="hold-lead-search"
              placeholder="Search name, phone, or locality..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="hold-lead-select">Select lead *</Label>
            <NativeSelect
              id="hold-lead-select"
              aria-label="Select lead for hold"
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
            >
              <option value="">Choose a lead...</option>
              {candidates.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.fullName} ({l.stage}) — {l.contact.phone ?? l.contact.maskedPhone ?? "no phone"}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={createHold.isPending || !selectedLeadId}>
              {createHold.isPending ? "Holding..." : "Confirm Hold (48h)"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExtendHoldDialog({
  hold,
  onClose,
}: {
  hold: { holdId: string; unitLabel: string } | null;
  onClose: () => void;
}) {
  const [hours, setHours] = useState(24);
  const extendHold = useExtendHoldMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hold) return;
    try {
      await extendHold.mutateAsync({ holdId: hold.holdId, hours });
      toast.success(`Extended hold by ${hours}h`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not extend hold");
    }
  };

  return (
    <Dialog open={Boolean(hold)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Extend Hold — {hold?.unitLabel}</DialogTitle>
        <DialogDescription>
          Owner / Manager only. Total hold duration is capped at 7 days (168h)
          from hold creation.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="extend-hours">Additional hours</Label>
            <NativeSelect
              id="extend-hours"
              value={String(hours)}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              <option value="24">+24 hours (1 day)</option>
              <option value="48">+48 hours (2 days)</option>
              <option value="72">+72 hours (3 days)</option>
            </NativeSelect>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={extendHold.isPending}>
              {extendHold.isPending ? "Extending..." : "Confirm extension"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ReleaseHoldDialog({
  hold,
  onClose,
}: {
  hold: { holdId: string; unitLabel: string } | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const releaseHold = useReleaseHoldMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hold) return;
    try {
      await releaseHold.mutateAsync({
        holdId: hold.holdId,
        reason: reason.trim() || undefined,
      });
      toast.success(`Released hold on ${hold.unitLabel}`);
      setReason("");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not release hold");
    }
  };

  return (
    <Dialog open={Boolean(hold)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Release Hold — {hold?.unitLabel}</DialogTitle>
        <DialogDescription>
          Returns this unit to Available immediately and records an audit entry.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="release-reason">Reason (optional)</Label>
            <Input
              id="release-reason"
              placeholder="e.g. Buyer chose another plot"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              Do not enter personal data in the reason.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={releaseHold.isPending}>
              {releaseHold.isPending ? "Releasing..." : "Confirm release"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditReraDialog({
  open,
  onOpenChange,
  project,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  project: ProjectSummaryItem;
}) {
  const [reraStatus, setReraStatus] = useState<"registered" | "not_applicable">(
    project.reraStatus,
  );
  const [reraNumber, setReraNumber] = useState(project.reraNumber ?? "");
  const [reraDecl, setReraDecl] = useState(
    project.reraDeclaration ?? "Not applicable (as declared by company)",
  );
  const updateRera = useUpdateProjectReraMutation(project.id);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateRera.mutateAsync({
        reraStatus,
        reraNumber: reraStatus === "registered" ? reraNumber.trim() : null,
        reraDeclaration:
          reraStatus === "not_applicable" ? reraDecl.trim() : null,
      });
      toast.success("Project RERA status updated & audit logged");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update RERA");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogTitle>Edit RERA Details — {project.name}</DialogTitle>
        <DialogDescription>
          RERA status and declaration are declared by the company, not legal
          advice.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="rera-status-select">RERA status</Label>
            <NativeSelect
              id="rera-status-select"
              value={reraStatus}
              onChange={(e) =>
                setReraStatus(e.target.value as "registered" | "not_applicable")
              }
            >
              <option value="registered">Registered</option>
              <option value="not_applicable">Not applicable</option>
            </NativeSelect>
          </div>

          {reraStatus === "registered" ? (
            <div className="space-y-1">
              <Label htmlFor="rera-number-input">RERA registration number *</Label>
              <Input
                id="rera-number-input"
                required
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="rera-decl-input">Company declaration text *</Label>
              <Input
                id="rera-decl-input"
                required
                value={reraDecl}
                onChange={(e) => setReraDecl(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updateRera.isPending}>
              {updateRera.isPending ? "Saving..." : "Save RERA"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditPlotPriceDialog({
  plot,
  onClose,
}: {
  plot: { id: string; plotNumber: string; pricePerSqft: number } | null;
  onClose: () => void;
}) {
  const [rate, setRate] = useState(plot ? String(plot.pricePerSqft) : "");
  const updatePrice = useUpdatePlotPriceMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plot) return;
    const numericRate = Math.round(Number(rate));
    if (!Number.isFinite(numericRate) || numericRate < 50) {
      toast.error("Enter a valid integer rate per sq ft");
      return;
    }
    try {
      await updatePrice.mutateAsync({
        plotId: plot.id,
        pricePerSqft: numericRate,
      });
      toast.success(`Updated Plot ${plot.plotNumber} price`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update price");
    }
  };

  return (
    <Dialog
      open={Boolean(plot)}
      onOpenChange={(o) => {
        if (!o) onClose();
        else if (plot) setRate(String(plot.pricePerSqft));
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogTitle>Edit Price — Plot {plot?.plotNumber}</DialogTitle>
        <DialogDescription>
          Owner / Admin only. Updates integer INR total automatically and logs
          old/new rates in the audit log.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="plot-rate-input">Price per sq ft (INR) *</Label>
            <Input
              id="plot-rate-input"
              type="number"
              min={50}
              max={500000}
              required
              defaultValue={plot?.pricePerSqft}
              onChange={(e) => setRate(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={updatePrice.isPending}>
              {updatePrice.isPending ? "Saving..." : "Update price"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
