"use client";

import { useState } from "react";
import { AlertTriangle, Ban, CreditCard, RotateCcw } from "lucide-react";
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
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import type { PaymentLedgerRow } from "@/lib/api-client";
import { formatINR } from "@/lib/format";
import { ALLOWED_PAYMENT_MODES, type AllowedPaymentMode } from "./booking-wizard-helpers";
import {
  useCancelBookingMutation,
  useRecordPaymentMutation,
  useReversePaymentMutation,
} from "./queries";

export function RecordPaymentDialog({
  open,
  onClose,
  bookingId,
  outstandingInr,
}: {
  open: boolean;
  onClose: () => void;
  bookingId: string;
  outstandingInr: number;
}) {
  const [amountInr, setAmountInr] = useState(
    outstandingInr > 0 ? String(outstandingInr) : "",
  );
  const [paymentMode, setPaymentMode] = useState<AllowedPaymentMode>("neft_rtgs");
  const [referenceNo, setReferenceNo] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mutation = useRecordPaymentMutation(bookingId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(amountInr));
    if (!Number.isSafeInteger(amt) || amt <= 0) {
      setErrorMsg("Enter a positive integer rupee amount.");
      return;
    }
    if (amt > outstandingInr) {
      setErrorMsg(`Amount cannot exceed remaining balance (${formatINR(outstandingInr)}).`);
      return;
    }
    if (!referenceNo.trim()) {
      setErrorMsg("Enter a transaction / cheque reference number.");
      return;
    }
    setErrorMsg(null);
    try {
      await mutation.mutateAsync({
        amountInr: amt,
        paymentMode,
        referenceNo: referenceNo.trim(),
      });
      toast.success("Payment recorded on append-only ledger");
      setReferenceNo("");
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to record payment";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-primary" />
          Record Payment
        </DialogTitle>
        <DialogDescription>
          Outstanding balance: {formatINR(outstandingInr)}. Banking channels
          only — cash payments are disabled.
        </DialogDescription>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="pay-amount">Amount (INR) *</Label>
            <Input
              id="pay-amount"
              type="number"
              min={1}
              max={outstandingInr}
              value={amountInr}
              onChange={(e) => setAmountInr(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pay-mode">Payment Mode *</Label>
            <NativeSelect
              id="pay-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as AllowedPaymentMode)}
            >
              {ALLOWED_PAYMENT_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pay-ref">Reference / UTR / Cheque # *</Label>
            <Input
              id="pay-ref"
              placeholder="e.g. UTR-HDFC-882910"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">Do not enter personal data in the reference.</p>
          </div>
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Record payment"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ReversePaymentDialog({
  target,
  onClose,
  bookingId,
}: {
  target: PaymentLedgerRow | null;
  onClose: () => void;
  bookingId: string;
}) {
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mutation = useReversePaymentMutation(bookingId);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (reason.trim().length < 3) {
      setErrorMsg("Enter a reversal reason (at least 3 characters).");
      return;
    }
    setErrorMsg(null);
    try {
      await mutation.mutateAsync({
        paymentId: target.id,
        body: { reason: reason.trim() },
      });
      toast.success("Reversal entry appended");
      setReason("");
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reverse payment";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2 text-warning">
          <RotateCcw className="h-5 w-5" />
          Reverse Payment Entry
        </DialogTitle>
        <DialogDescription>
          Appends an exact negative reversal of{" "}
          {target ? formatINR(target.amountInr) : ""} ({target?.referenceNo}).
          Original ledger rows cannot be deleted or edited.
        </DialogDescription>
        <form onSubmit={handleConfirm} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="rev-reason">Reversal Reason *</Label>
            <Textarea
              id="rev-reason"
              placeholder="e.g. Cheque returned unpaid / duplicate UTR"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">Do not enter personal data in the reason.</p>
          </div>
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Keep entry
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Reversing..." : "Confirm Reversal"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CancelBookingDialog({
  open,
  onClose,
  bookingId,
  bookingNumber,
}: {
  open: boolean;
  onClose: () => void;
  bookingId: string;
  bookingNumber: string;
}) {
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mutation = useCancelBookingMutation(bookingId);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setErrorMsg("Enter a cancellation reason (at least 3 characters).");
      return;
    }
    setErrorMsg(null);
    try {
      await mutation.mutateAsync({ reason: reason.trim() });
      toast.success("Booking cancelled; unit returned to Available");
      setReason("");
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to cancel booking";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2 text-destructive">
          <Ban className="h-5 w-5" />
          Cancel Booking {bookingNumber}
        </DialogTitle>
        <DialogDescription>
          Cancelling releases the plot/parcel back to Available and moves the lead
          back to Negotiation.
        </DialogDescription>
        <div className="mt-2 flex items-start gap-2 rounded border border-warning/40 bg-warning/10 p-2.5 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>
            Payment ledger entries stay intact. Refunds are handled offline outside
            this CRM and are out of scope.
          </span>
        </div>
        <form onSubmit={handleConfirm} className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="cancel-booking-reason">Cancellation Reason *</Label>
            <Textarea
              id="cancel-booking-reason"
              placeholder="e.g. Buyer requested cancellation prior to agreement"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">Do not enter personal data in the reason.</p>
          </div>
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Keep booking
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Cancelling..." : "Confirm Cancellation"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
