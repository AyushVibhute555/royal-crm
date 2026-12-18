"use client";

import { useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import type { PipelineCardItem } from "@/lib/api-client";
import { LOST_REASONS } from "../leads/constants";

interface LostReasonDialogProps {
  card: PipelineCardItem | null;
  onClose: () => void;
  onConfirm: (reason: string, note: string) => void;
  submitting: boolean;
}

export function LostReasonDialog({
  card,
  onClose,
  onConfirm,
  submitting,
}: LostReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setError("A reason is required when marking a lead as Lost.");
      return;
    }
    setError(null);
    onConfirm(reason, note.trim());
    setReason("");
    setNote("");
  };

  return (
    <Dialog
      open={Boolean(card)}
      onOpenChange={(open) => {
        if (!open) {
          setReason("");
          setNote("");
          setError(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          Mark Lead as Lost
        </DialogTitle>
        <DialogDescription>
          Select why {card?.fullName ?? "this lead"} was lost before moving it to
          the Lost column.
        </DialogDescription>

        <form onSubmit={handleConfirm} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="pipeline-lost-reason">Lost reason *</Label>
            <NativeSelect
              id="pipeline-lost-reason"
              aria-label="Lost reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
            >
              <option value="">Select reason...</option>
              {LOST_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pipeline-lost-note">Notes (optional)</Label>
            <Textarea
              id="pipeline-lost-note"
              placeholder="Any specific price, locality, or competitor context..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              Do not enter personal data in lost notes.
            </p>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting}>
              {submitting ? "Saving..." : "Confirm Lost"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface BookedConfirmDialogProps {
  card: PipelineCardItem | null;
  onClose: () => void;
  onConfirm: () => void;
  submitting: boolean;
}

export function BookedConfirmDialog({
  card,
  onClose,
  onConfirm,
  submitting,
}: BookedConfirmDialogProps) {
  return (
    <Dialog open={Boolean(card)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2 text-success">
          <CheckCircle2 className="h-5 w-5" />
          Mark Lead as Booked
        </DialogTitle>
        <DialogDescription>
          Plot and payment details come with Inventory (M3). Confirming will
          move <strong>{card?.fullName}</strong> to Booked and flag the record as{" "}
          <strong>booking details pending</strong>.
        </DialogDescription>

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={submitting} onClick={onConfirm}>
            {submitting ? "Booking..." : "Confirm Booked"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
