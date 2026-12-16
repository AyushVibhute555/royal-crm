"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CreditCard,
  Download,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaymentLedgerRow } from "@/lib/api-client";
import { formatIndianCompact, formatINR } from "@/lib/format";
import {
  CancelBookingDialog,
  RecordPaymentDialog,
  ReversePaymentDialog,
} from "./booking-action-dialogs";
import { getPaymentModeLabel } from "./booking-wizard-helpers";
import { useBookingDetailQuery } from "./queries";

export function BookingDetailWorkspace({
  bookingId,
  userRole,
}: {
  bookingId: string;
  userRole: string;
}) {
  const isOwner = userRole === "owner_admin";
  const canWrite = isOwner || userRole === "manager";

  const [payOpen, setPayOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<PaymentLedgerRow | null>(
    null,
  );
  const [cancelOpen, setCancelOpen] = useState(false);

  const detailQuery = useBookingDetailQuery(bookingId);

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Card className="border-destructive/40 bg-destructive/5 p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
        <div className="font-medium text-destructive">
          Unable to load booking detail
        </div>
        <Link
          href="/bookings"
          className="mt-3 inline-flex text-xs font-medium text-primary hover:underline"
        >
          Back to Bookings
        </Link>
      </Card>
    );
  }

  const { booking: b, installments, payments } = detailQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/bookings"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Bookings
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold text-foreground">
              {b.bookingNumber}
            </h1>
            <Badge
              variant={b.status === "confirmed" ? "success" : "secondary"}
              className="capitalize"
            >
              {b.status}
            </Badge>
            {b.isOverdue && <Badge variant="destructive">Overdue</Badge>}
            {!canWrite && <Badge variant="outline">Read-only</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {b.projectName} ({b.projectLocality}, {b.projectCity}) •{" "}
            {b.unitLabel} • {b.reraLine}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <>
              <a
                href={`/api/documents/bookings/${b.id}/acknowledgement`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4" />
                Open Acknowledgement PDF
              </a>
              <a
                href={`/api/documents/bookings/${b.id}/acknowledgement?download=1`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </a>
            </>
          )}
          {canWrite && b.status === "confirmed" && b.outstandingInr > 0 && (
            <Button type="button" size="sm" onClick={() => setPayOpen(true)}>
              <CreditCard className="h-4 w-4" />
              Record payment
            </Button>
          )}
          {isOwner && b.status === "confirmed" && (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setCancelOpen(true)}
            >
              <Ban className="h-4 w-4" />
              Cancel booking
            </Button>
          )}
        </div>
      </div>

      {b.status === "cancelled" && (
        <Card className="border-warning/40 bg-warning/10 p-3 text-xs">
          <div className="font-semibold text-foreground">
            Booking cancelled on {b.cancelledAt?.slice(0, 10) ?? "—"} by{" "}
            {b.cancelledByName ?? "Owner"}
          </div>
          <div className="text-muted-foreground">
            Reason: {b.cancelReason ?? "—"}. {b.refundNotice}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Agreed Price</div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {formatINR(b.agreedPriceInr)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {formatIndianCompact(b.agreedPriceInr)}
            {b.discountInr > 0 ? ` • Discount ${formatINR(b.discountInr)}` : ""}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Net Paid</div>
          <div className="mt-1 font-mono text-lg font-semibold text-success">
            {formatINR(b.netPaidInr)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Collected {formatINR(b.collectedInr)}
            {b.reversedInr > 0 ? ` − Reversed ${formatINR(b.reversedInr)}` : ""}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Outstanding</div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {formatINR(b.outstandingInr)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {b.nextDueDate
              ? `Next due ${b.nextDueDate}: ${formatINR(b.nextDueAmountInr ?? 0)}`
              : "Settled / Closed"}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Buyer Lead</div>
          <div className="mt-1 text-sm font-semibold">
            <Link
              href={`/leads/${b.leadId}`}
              className="text-primary hover:underline"
            >
              {b.leadName}
            </Link>
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {b.leadPhone ?? "No phone"}
          </div>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Installment Schedule (Immutable • FIFO Paid Coverage)
          </h2>
          <span className="text-xs text-muted-foreground">
            Evaluated against {detailQuery.data.serverDateIST} (Asia/Kolkata)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Milestone</th>
                <th className="py-2 pr-3">Due Date</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3 text-right">Paid (FIFO)</th>
                <th className="py-2 pr-3 text-right">Balance</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {installments.map((inst) => (
                <tr key={inst.id}>
                  <td className="py-2 pr-3 font-mono">{inst.sortOrder}</td>
                  <td className="py-2 pr-3 font-medium">{inst.milestoneName}</td>
                  <td className="py-2 pr-3 font-mono">{inst.dueDate}</td>
                  <td className="py-2 pr-3 text-right font-mono">
                    {formatINR(inst.amountInr)}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-success">
                    {formatINR(inst.paidInr)}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">
                    {formatINR(inst.remainingInr)}
                  </td>
                  <td className="py-2">
                    <Badge
                      variant={
                        inst.status === "paid"
                          ? "success"
                          : inst.status === "overdue"
                            ? "destructive"
                            : inst.status === "partial"
                              ? "warning"
                              : "outline"
                      }
                      className="capitalize"
                    >
                      {inst.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Append-Only Payments Ledger
          </h2>
          <span className="text-xs text-muted-foreground">
            Entries cannot be edited or deleted; Owner reversals append negative
            entries.
          </span>
        </div>
        {payments.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No payments recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Reference</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 pr-3">Recorded By</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 font-mono">
                      {p.paidAt.slice(0, 10)}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          p.entryType === "reversal"
                            ? "destructive"
                            : p.isReversed
                              ? "secondary"
                              : "success"
                        }
                        className="capitalize"
                      >
                        {p.entryType === "reversal"
                          ? "Reversal"
                          : p.isReversed
                            ? "Reversed"
                            : "Payment"}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">
                      {getPaymentModeLabel(p.paymentMode)}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {p.referenceNo}
                      {p.reason && (
                        <div className="font-sans text-[11px] text-muted-foreground">
                          {p.reason}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-mono font-semibold ${
                        p.amountInr < 0 ? "text-destructive" : "text-success"
                      }`}
                    >
                      {formatINR(p.amountInr)}
                    </td>
                    <td className="py-2 pr-3">{p.recordedByName ?? "—"}</td>
                    <td className="py-2 text-right">
                      {isOwner &&
                        p.entryType === "payment" &&
                        !p.isReversed && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setReverseTarget(p)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reverse
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <RecordPaymentDialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        bookingId={b.id}
        outstandingInr={b.outstandingInr}
      />
      <ReversePaymentDialog
        target={reverseTarget}
        onClose={() => setReverseTarget(null)}
        bookingId={b.id}
      />
      <CancelBookingDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        bookingId={b.id}
        bookingNumber={b.bookingNumber}
      />
    </div>
  );
}
