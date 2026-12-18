"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import {
  useProjectDetailQuery,
  useProjectsListQuery,
} from "@/features/inventory/queries";
import { useLeadsListQuery } from "@/features/leads/queries";
import { formatIndianCompact, formatINR } from "@/lib/format";
import {
  ALLOWED_PAYMENT_MODES,
  allocateMilestonesForWizard,
  type AllowedPaymentMode,
  type WizardMilestone,
} from "./booking-wizard-helpers";
import {
  useBookingSettingsQuery,
  useCreateBookingMutation,
} from "./queries";

export interface BookingWizardAssetPreset {
  assetType: "plot" | "parcel";
  assetId: string;
  projectId: string;
  label: string;
  basePriceInr: number;
  heldLeadId?: string | null;
  heldLeadName?: string | null;
}

export interface BookingWizardLeadPreset {
  leadId: string;
  leadName: string;
  projectId?: string | null;
}

interface BookingWizardDialogProps {
  open: boolean;
  onClose: () => void;
  userRole: string;
  assetPreset?: BookingWizardAssetPreset | null;
  leadPreset?: BookingWizardLeadPreset | null;
  onBooked?: (bookingId: string) => void;
}

export function BookingWizardDialog(props: BookingWizardDialogProps) {
  const { open, onClose } = props;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        {open ? <BookingWizardBody {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function BookingWizardBody({
  open,
  onClose,
  userRole,
  assetPreset,
  leadPreset,
  onBooked,
}: BookingWizardDialogProps) {
  const router = useRouter();
  const isOwnerAdmin = userRole === "owner_admin";

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [projectId, setProjectId] = useState(
    assetPreset?.projectId ?? leadPreset?.projectId ?? "",
  );
  const [selectedUnitKey, setSelectedUnitKey] = useState(
    assetPreset ? `${assetPreset.assetType}:${assetPreset.assetId}` : "",
  );
  const [leadId, setLeadId] = useState(
    assetPreset?.heldLeadId ?? leadPreset?.leadId ?? "",
  );
  const [discountStr, setDiscountStr] = useState("0");
  const [discountReason, setDiscountReason] = useState("");
  const [tokenStr, setTokenStr] = useState("");
  const [recordTokenNow, setRecordTokenNow] = useState(true);
  const [tokenMode, setTokenMode] = useState<AllowedPaymentMode>("upi");
  const [tokenRef, setTokenRef] = useState("");
  const [templateId, setTemplateId] = useState<
    "full_30d" | "phased" | "loan_assisted" | "custom"
  >("phased");
  const [milestones, setMilestones] = useState<WizardMilestone[]>([]);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settingsQuery = useBookingSettingsQuery(open);
  const projectsQuery = useProjectsListQuery();
  const boardQuery = useProjectDetailQuery(
    projectId,
    {},
    open && !assetPreset && Boolean(projectId),
  );
  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 100,
    sortBy: "createdAt",
    sortDir: "desc",
  });
  const createBooking = useCreateBookingMutation();

  const activeLeadId = assetPreset?.heldLeadId ?? leadPreset?.leadId ?? leadId;

  const selectedUnit = useMemo(() => {
    if (assetPreset) {
      return {
        assetType: assetPreset.assetType,
        assetId: assetPreset.assetId,
        label: assetPreset.label,
        basePriceInr: assetPreset.basePriceInr,
        isHeldByLead: Boolean(assetPreset.heldLeadId),
      };
    }
    const [kind, id] = selectedUnitKey.split(":");
    if (!id || !boardQuery.data) return null;
    if (kind === "plot") {
      const p = boardQuery.data.plots.find((x) => x.id === id);
      return p
        ? {
            assetType: "plot" as const,
            assetId: p.id,
            label: `Plot ${p.plotNumber}`,
            basePriceInr: p.totalPriceInr,
            isHeldByLead: p.status === "hold",
          }
        : null;
    }
    const pr = boardQuery.data.parcels.find((x) => x.id === id);
    return pr
      ? {
          assetType: "parcel" as const,
          assetId: pr.id,
          label: `Parcel ${pr.parcelCode}`,
          basePriceInr: pr.totalPriceInr,
          isHeldByLead: pr.status === "hold",
        }
      : null;
  }, [assetPreset, selectedUnitKey, boardQuery.data]);

  const selectableUnits = useMemo(() => {
    if (!boardQuery.data) return [];
    const plotOpts = boardQuery.data.plots
      .filter(
        (p) =>
          p.status === "available" ||
          (p.status === "hold" && p.holdLeadId === activeLeadId),
      )
      .map((p) => ({
        key: `plot:${p.id}`,
        label: `Plot ${p.plotNumber} (${p.areaSqft} sq ft) — ${formatINR(p.totalPriceInr)}${p.status === "hold" ? " [Held]" : ""}`,
      }));
    const parcelOpts = boardQuery.data.parcels
      .filter(
        (p) =>
          p.status === "available" ||
          (p.status === "hold" && p.holdLeadId === activeLeadId),
      )
      .map((p) => ({
        key: `parcel:${p.id}`,
        label: `Parcel ${p.parcelCode} — ${formatINR(p.totalPriceInr)}${p.status === "hold" ? " [Held]" : ""}`,
      }));
    return [...plotOpts, ...parcelOpts];
  }, [boardQuery.data, activeLeadId]);

  const basePriceInr = selectedUnit?.basePriceInr ?? 0;
  const discountInr = Math.max(0, Math.round(Number(discountStr) || 0));
  const agreedPriceInr = Math.max(0, basePriceInr - discountInr);
  const capBps = settingsQuery.data?.managerDiscountCapBps ?? 200;
  const exceedsCap =
    basePriceInr > 0 &&
    BigInt(discountInr) * 10_000n > BigInt(basePriceInr) * BigInt(capBps);
  const parsedTokenInr =
    tokenStr.trim() !== ""
      ? Math.max(0, Math.round(Number(tokenStr) || 0))
      : Math.floor(agreedPriceInr * 0.1);

  const scheduleSum = milestones.reduce((s, m) => s + (m.amountInr || 0), 0);
  const scheduleExactMatch =
    milestones.length > 0 &&
    milestones.every((m) => m.milestoneName.trim() && m.dueDate && m.amountInr > 0) &&
    scheduleSum === agreedPriceInr;

  const rebuildSchedule = (
    nextTpl: "full_30d" | "phased" | "loan_assisted",
    tokenAmt: number,
  ) => {
    const tpl = settingsQuery.data?.scheduleTemplates.find((t) => t.id === nextTpl);
    if (!tpl || agreedPriceInr <= 0) return;
    setTemplateId(nextTpl);
    setMilestones(
      allocateMilestonesForWizard(agreedPriceInr, tpl.milestones, tokenAmt),
    );
  };

  const goToStep2 = () => {
    if (!selectedUnit) {
      setErrorMsg("Select an available or matching held plot/parcel.");
      return;
    }
    if (!activeLeadId) {
      setErrorMsg("Select a non-lost lead for this booking.");
      return;
    }
    setErrorMsg(null);
    if (!tokenStr) {
      setTokenStr(String(Math.floor(selectedUnit.basePriceInr * 0.1)));
    }
    setStep(2);
  };

  const goToStep3 = () => {
    if (discountInr >= basePriceInr) {
      setErrorMsg("Discount must be less than base price.");
      return;
    }
    if (discountInr > 0 && !discountReason.trim()) {
      setErrorMsg("Enter a discount reason.");
      return;
    }
    if (exceedsCap && !isOwnerAdmin) {
      setErrorMsg(`Manager discount is capped at ${(capBps / 100).toFixed(2).replace(/\.00$/, "")}% (${capBps} bps).`);
      return;
    }
    if (parsedTokenInr <= 0 || parsedTokenInr >= agreedPriceInr) {
      setErrorMsg("Token amount must be positive and less than agreed price.");
      return;
    }
    if (recordTokenNow && tokenRef.trim().length < 2) {
      setErrorMsg("Enter the token payment reference / UTR number.");
      return;
    }
    setErrorMsg(null);
    if (templateId !== "custom") {
      rebuildSchedule(templateId, parsedTokenInr);
    }
    setStep(3);
  };

  const goToStep4 = () => {
    if (!scheduleExactMatch) {
      setErrorMsg(
        `Milestones total (${formatINR(scheduleSum)}) must equal agreed price (${formatINR(agreedPriceInr)}).`,
      );
      return;
    }
    setErrorMsg(null);
    setStep(4);
  };

  const handleConfirm = async () => {
    if (!selectedUnit || !activeLeadId) return;
    setErrorMsg(null);
    try {
      const res = await createBooking.mutateAsync({
        idempotencyKey,
        body: {
          assetType: selectedUnit.assetType,
          assetId: selectedUnit.assetId,
          leadId: activeLeadId,
          discountInr,
          ...(discountInr > 0 ? { discountReason: discountReason.trim() } : {}),
          scheduleTemplate: templateId,
          tokenAmountInr: milestones[0]!.amountInr,
          milestones,
          ...(recordTokenNow
            ? {
                tokenPayment: {
                  paymentMode: tokenMode,
                  referenceNo: tokenRef.trim(),
                },
              }
            : {}),
        },
      });
      toast.success(`Booking ${res.booking.bookingNumber} confirmed`);
      onClose();
      onBooked?.(res.booking.id);
      router.push(`/bookings/${res.booking.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create booking";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const eligibleLeads = (leadsQuery.data?.items ?? []).filter(
    (l) => l.stage !== "lost",
  );

  return (
    <>
      <DialogTitle>Create Booking — Step {step} of 4</DialogTitle>
        <DialogDescription>
          Atomically reserves inventory, converts any matching hold, and builds
          an append-only payment schedule.
        </DialogDescription>

        <div className="mt-3 flex gap-1.5 text-xs">
          {[
            [1, "1. Unit & Lead"],
            [2, "2. Price & Token"],
            [3, "3. Schedule"],
            [4, "4. Review"],
          ].map(([n, label]) => (
            <Badge
              key={String(n)}
              variant={step === n ? "default" : Number(n) < step ? "success" : "outline"}
            >
              {label}
            </Badge>
          ))}
        </div>

        <div className="mt-4 space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              {assetPreset ? (
                <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
                  <div className="font-semibold text-foreground">
                    {assetPreset.label}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Base price: {formatINR(assetPreset.basePriceInr)} (
                    {formatIndianCompact(assetPreset.basePriceInr)})
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="bw-project">Project *</Label>
                    <NativeSelect
                      id="bw-project"
                      value={projectId}
                      onChange={(e) => {
                        setProjectId(e.target.value);
                        setSelectedUnitKey("");
                      }}
                    >
                      <option value="">Select project...</option>
                      {(projectsQuery.data?.items ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.reraStatus === "registered" ? p.reraNumber ?? "RERA Pending" : "Non-RERA"})
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bw-unit">Available / Matching Held Unit *</Label>
                    <NativeSelect
                      id="bw-unit"
                      value={selectedUnitKey}
                      disabled={!projectId}
                      onChange={(e) => setSelectedUnitKey(e.target.value)}
                    >
                      <option value="">Select unit...</option>
                      {selectableUnits.map((u) => (
                        <option key={u.key} value={u.key}>
                          {u.label}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="bw-lead">Buyer Lead *</Label>
                {assetPreset?.heldLeadId ? (
                  <Input
                    id="bw-lead"
                    readOnly
                    className="bg-muted"
                    value={
                      assetPreset.heldLeadName ??
                      `Held Lead (${assetPreset.heldLeadId.slice(0, 8)})`
                    }
                  />
                ) : leadPreset ? (
                  <Input
                    id="bw-lead"
                    readOnly
                    className="bg-muted"
                    value={leadPreset.leadName}
                  />
                ) : (
                  <NativeSelect
                    id="bw-lead"
                    value={leadId}
                    onChange={(e) => setLeadId(e.target.value)}
                  >
                    <option value="">Select non-lost lead...</option>
                    {eligibleLeads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.fullName ?? "Lead"} — {l.stage}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                {selectedUnit?.isHeldByLead && (
                  <p className="text-xs text-success">
                    Active hold for this lead will convert automatically on booking.
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Base Unit Price</Label>
                  <div className="rounded border border-border bg-muted/40 px-3 py-2 font-mono text-sm font-semibold">
                    {formatINR(basePriceInr)}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bw-discount">Discount (INR)</Label>
                  <Input
                    id="bw-discount"
                    type="number"
                    min={0}
                    value={discountStr}
                    onChange={(e) => setDiscountStr(e.target.value)}
                  />
                  {exceedsCap && !isOwnerAdmin && (
                    <p className="text-xs text-destructive">
                      Exceeds {(capBps / 100).toFixed(2).replace(/\.00$/, "")}% ({capBps} bps) Manager limit.
                    </p>
                  )}
                </div>
              </div>

              {discountInr > 0 && (
                <div className="space-y-1">
                  <Label htmlFor="bw-discount-reason">Discount Reason *</Label>
                  <Input
                    id="bw-discount-reason"
                    placeholder="Reason for discount..."
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">Do not enter personal data in the reason.</p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Agreed Price</Label>
                  <div className="rounded border border-primary/40 bg-primary/5 px-3 py-2 font-mono text-sm font-semibold text-primary">
                    {formatINR(agreedPriceInr)} ({formatIndianCompact(agreedPriceInr)})
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bw-token">Booking Token (INR) *</Label>
                  <Input
                    id="bw-token"
                    type="number"
                    min={1}
                    value={tokenStr}
                    onChange={(e) => setTokenStr(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-md border border-border p-3">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={recordTokenNow}
                    onChange={(e) => setRecordTokenNow(e.target.checked)}
                  />
                  Record token receipt immediately on ledger (no cash option)
                </label>
                {recordTokenNow && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <NativeSelect
                      aria-label="Token payment mode"
                      value={tokenMode}
                      onChange={(e) =>
                        setTokenMode(e.target.value as AllowedPaymentMode)
                      }
                    >
                      {ALLOWED_PAYMENT_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </NativeSelect>
                    <Input
                      aria-label="Token payment reference"
                      placeholder="UTR / Cheque / Ref #"
                      value={tokenRef}
                      onChange={(e) => setTokenRef(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label>Payment Schedule Template</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Editable templates — no legal or tax computation.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["full_30d", "phased", "loan_assisted"] as const).map((tid) => (
                    <Button
                      key={tid}
                      type="button"
                      size="sm"
                      variant={templateId === tid ? "default" : "outline"}
                      onClick={() => rebuildSchedule(tid, parsedTokenInr)}
                    >
                      {tid === "full_30d"
                        ? "Full (30d)"
                        : tid === "phased"
                          ? "Phased 10/40/50"
                          : "Loan 10/20/70"}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {milestones.map((m, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded border border-border p-2"
                  >
                    <Input
                      aria-label={`Milestone ${idx + 1} name`}
                      className="col-span-5"
                      value={m.milestoneName}
                      onChange={(e) => {
                        setTemplateId("custom");
                        setMilestones((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, milestoneName: e.target.value }
                              : row,
                          ),
                        );
                      }}
                    />
                    <Input
                      aria-label={`Milestone ${idx + 1} due date`}
                      type="date"
                      className="col-span-3"
                      value={m.dueDate}
                      onChange={(e) => {
                        setTemplateId("custom");
                        setMilestones((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, dueDate: e.target.value } : row,
                          ),
                        );
                      }}
                    />
                    <Input
                      aria-label={`Milestone ${idx + 1} amount`}
                      type="number"
                      min={1}
                      className="col-span-3 font-mono"
                      value={String(m.amountInr)}
                      onChange={(e) => {
                        setTemplateId("custom");
                        const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                        setMilestones((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, amountInr: val } : row,
                          ),
                        );
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="col-span-1"
                      disabled={milestones.length <= 1 || idx === 0}
                      onClick={() => {
                        setTemplateId("custom");
                        setMilestones((prev) => prev.filter((_, rIdx) => rIdx !== idx));
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTemplateId("custom");
                    setMilestones((prev) => [
                      ...prev,
                      {
                        milestoneName: `Installment ${prev.length + 1}`,
                        dueDate: prev[prev.length - 1]?.dueDate ?? "",
                        amountInr: Math.max(1, agreedPriceInr - scheduleSum),
                      },
                    ]);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add milestone
                </Button>
                <div
                  className={
                    scheduleExactMatch
                      ? "inline-flex items-center gap-1 font-medium text-success"
                      : "inline-flex items-center gap-1 font-medium text-destructive"
                  }
                >
                  {scheduleExactMatch ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <AlertCircle className="h-4 w-4" />
                  )}
                  Schedule total: {formatINR(scheduleSum)} / Agreed:{" "}
                  {formatINR(agreedPriceInr)}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-muted-foreground">Unit:</span>{" "}
                  <strong>{selectedUnit?.label}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Agreed Price:</span>{" "}
                  <strong className="font-mono">{formatINR(agreedPriceInr)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Discount:</span>{" "}
                  <span className="font-mono">{formatINR(discountInr)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Token Payment:</span>{" "}
                  <span>
                    {recordTokenNow
                      ? `${formatINR(milestones[0]?.amountInr ?? 0)} (${tokenMode.toUpperCase()} • ${tokenRef})`
                      : "Pending receipt"}
                  </span>
                </div>
              </div>
              <div className="border-t border-border pt-2">
                <div className="mb-1 font-semibold">
                  Schedule ({milestones.length} installments)
                </div>
                {milestones.map((m, idx) => (
                  <div key={idx} className="flex justify-between py-0.5">
                    <span>
                      {idx + 1}. {m.milestoneName} ({m.dueDate})
                    </span>
                    <span className="font-mono">{formatINR(m.amountInr)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-between pt-2">
            <div>
              {step > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={createBooking.isPending}
                  onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
                >
                  Back
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              {step === 1 && (
                <Button type="button" onClick={goToStep2}>
                  Next: Pricing
                </Button>
              )}
              {step === 2 && (
                <Button type="button" onClick={goToStep3}>
                  Next: Schedule
                </Button>
              )}
              {step === 3 && (
                <Button type="button" onClick={goToStep4}>
                  Review Booking
                </Button>
              )}
              {step === 4 && (
                <Button
                  type="button"
                  disabled={createBooking.isPending}
                  onClick={() => void handleConfirm()}
                >
                  {createBooking.isPending ? "Confirming..." : "Confirm Booking"}
                </Button>
              )}
            </div>
          </div>
        </div>
    </>
  );
}
