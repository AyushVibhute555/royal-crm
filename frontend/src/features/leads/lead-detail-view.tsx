"use client";

import { useState } from "react";
import {
  AlertCircle,
  Eye,
  GitMerge,
  Lock,
  MessageSquareShare,
  Sparkles,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/textarea";
import { BookingWizardDialog } from "@/features/bookings/booking-wizard-dialog";
import { CostSheetDialog } from "@/features/bookings/cost-sheet-dialog";
import { ShareWhatsappDialog } from "@/features/inbox/share-whatsapp-dialog";
import type { LeadOptionsResponse } from "@/lib/api-client";
import {
  LEAD_STAGES,
  LOST_REASONS,
  SCORE_METHODOLOGY_LABEL,
  formatStageLabel,
  getScoreBandVariant,
  getStageBadgeVariant,
} from "./constants";
import { LeadDetailTabs } from "./lead-detail-tabs";
import { MergeLeadDialog } from "./merge-lead-dialog";
import {
  useLeadDetailQuery,
  useRevealContactMutation,
  useUpdateLeadMutation,
} from "./queries";

interface LeadDetailViewProps {
  leadId: string;
  options?: LeadOptionsResponse;
  isAgent: boolean;
}

export function LeadDetailView({
  leadId,
  options,
  isAgent,
}: LeadDetailViewProps) {
  const detailQuery = useLeadDetailQuery(leadId);
  const updateLead = useUpdateLeadMutation(leadId);
  const revealMutation = useRevealContactMutation(leadId);

  const [revealed, setRevealed] = useState<{
    leadId: string;
    phone: string | null;
    email: string | null;
    remainingToday: number;
  } | null>(null);

  const [pendingLostStage, setPendingLostStage] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [lostError, setLostError] = useState<string | null>(null);
  const [newTag, setNewTag] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [costSheetOpen, setCostSheetOpen] = useState(false);
  const [shareWhatsappOpen, setShareWhatsappOpen] = useState(false);

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-4 w-4" />
          Unable to load lead details
        </div>
        <p className="mt-1 text-xs">
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : "This lead could not be retrieved."}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => void detailQuery.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }

  const detail = detailQuery.data;
  const lead = detail.lead;
  const activeReveal = revealed?.leadId === lead.id ? revealed : null;
  const displayPhone = activeReveal?.phone ?? lead.contact.phone ?? lead.contact.maskedPhone;
  const displayEmail = activeReveal?.email ?? lead.contact.email ?? lead.contact.maskedEmail;
  const remainingToday =
    activeReveal?.remainingToday ?? detail.revealQuota.remainingToday;

  const handleStageChange = async (nextStage: string) => {
    setLostError(null);
    if (nextStage === "booked") {
      if (isAgent) {
        toast.error("Only owners and managers can create bookings");
        return;
      }
      setWizardOpen(true);
      return;
    }
    if (nextStage === "lost") {
      setPendingLostStage(true);
      return;
    }
    setPendingLostStage(false);
    try {
      await updateLead.mutateAsync({ stage: nextStage as never });
      toast.success(`Moved stage to ${formatStageLabel(nextStage)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update stage");
    }
  };

  const handleConfirmLost = async () => {
    if (!lostReason) {
      setLostError("A reason is required when marking a lead as Lost.");
      return;
    }
    setLostError(null);
    try {
      await updateLead.mutateAsync({
        stage: "lost",
        lostReason,
      });
      setPendingLostStage(false);
      setLostReason("");
      toast.success("Marked lead as Lost");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to mark Lost";
      setLostError(msg);
      toast.error(msg);
    }
  };

  const handleReveal = async () => {
    try {
      const res = await revealMutation.mutateAsync(
        "Advisor clicked Reveal contact",
      );
      setRevealed({
        leadId: lead.id,
        phone: res.phone,
        email: res.email,
        remainingToday: res.remainingToday,
      });
      toast.success(
        `Contact revealed & audit logged (${res.remainingToday}/${res.dailyLimit} left today)`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reveal blocked");
    }
  };

  const handleAddTag = async () => {
    const clean = newTag.trim().toLowerCase().replace(/\s+/g, "-");
    if (!clean) return;
    if (lead.tags.includes(clean)) {
      setNewTag("");
      return;
    }
    try {
      await updateLead.mutateAsync({ tags: [...lead.tags, clean] });
      setNewTag("");
      toast.success(`Added tag #${clean}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add tag");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-semibold text-foreground">
                {lead.fullName}
              </h2>
              <Badge variant={getStageBadgeVariant(lead.stage)}>
                {formatStageLabel(lead.stage)}
              </Badge>
              {lead.bookingDetailsPending && (
                <Badge variant="warning">Booking details pending</Badge>
              )}
              {lead.lostReason && (
                <Badge variant="outline" className="text-destructive">
                  Reason: {lead.lostReason.replace(/_/g, " ")}
                </Badge>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-foreground">
                {lead.contact.canReveal && !activeReveal && (
                  <Lock className="h-3.5 w-3.5 text-warning" />
                )}
                {displayPhone ?? "No phone"}
              </span>
              {displayEmail && (
                <span className="text-muted-foreground">{displayEmail}</span>
              )}
              {lead.contact.canReveal && !activeReveal && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-xs"
                  disabled={revealMutation.isPending}
                  onClick={() => void handleReveal()}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {revealMutation.isPending
                    ? "Revealing..."
                    : `Reveal contact (${remainingToday}/${detail.revealQuota.dailyLimit} left)`}
                </Button>
              )}
              {activeReveal && (
                <Badge variant="success" className="text-[10px]">
                  Revealed • audit logged ({remainingToday} left today)
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isAgent &&
              lead.stage !== "lost" &&
              (lead.bookingDetailsPending || lead.stage !== "booked") && (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => setWizardOpen(true)}
                >
                  {lead.bookingDetailsPending ? "Complete booking" : "Book plot"}
                </Button>
              )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setCostSheetOpen(true)}
            >
              Cost sheet
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setShareWhatsappOpen(true)}
              data-testid="lead-share-wa-btn"
            >
              <MessageSquareShare className="h-3.5 w-3.5" />
              Send WhatsApp brochure
            </Button>
            <Button
              type="button"
              size="sm"
              variant={detail.duplicatesCount > 0 ? "secondary" : "outline"}
              className="h-8 gap-1.5 text-xs"
              onClick={() => setMergeOpen(true)}
            >
              <GitMerge className="h-3.5 w-3.5" />
              Duplicates
              {detail.duplicatesCount > 0 ? ` (${detail.duplicatesCount})` : ""}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor={`stage-select-${lead.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              Pipeline stage
            </label>
            <NativeSelect
              id={`stage-select-${lead.id}`}
              aria-label="Lead stage"
              value={pendingLostStage ? "lost" : lead.stage}
              onChange={(e) => void handleStageChange(e.target.value)}
            >
              {LEAD_STAGES.map((s) => (
                <option
                  key={s.value}
                  value={s.value}
                  disabled={isAgent && s.value === "booked"}
                >
                  {s.label}
                  {isAgent && s.value === "booked" ? " (Manager+)" : ""}
                </option>
              ))}
            </NativeSelect>
          </div>

          {!isAgent && (
            <div className="space-y-1">
              <label
                htmlFor={`owner-select-${lead.id}`}
                className="text-xs font-medium text-muted-foreground"
              >
                Assigned advisor
              </label>
              <NativeSelect
                id={`owner-select-${lead.id}`}
                aria-label="Assigned advisor"
                value={lead.ownerId ?? ""}
                onChange={async (e) => {
                  try {
                    await updateLead.mutateAsync({
                      ownerId: e.target.value || null,
                    });
                    toast.success("Advisor updated");
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : "Update failed",
                    );
                  }
                }}
              >
                <option value="">Unassigned</option>
                {(options?.owners ?? [])
                  .filter((o) => o.role !== "marketing")
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
              </NativeSelect>
            </div>
          )}
        </div>

        {pendingLostStage && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 space-y-2">
            <div className="text-xs font-semibold text-destructive">
              Mark as Lost — reason required
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <NativeSelect
                aria-label="Lost reason"
                className="w-60"
                value={lostReason}
                onChange={(e) => {
                  setLostReason(e.target.value);
                  setLostError(null);
                }}
              >
                <option value="">Select reason...</option>
                {LOST_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </NativeSelect>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={updateLead.isPending}
                onClick={() => void handleConfirmLost()}
              >
                Confirm Lost
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPendingLostStage(false);
                  setLostError(null);
                }}
              >
                Cancel
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Select a coded reason only; do not enter personal data.
            </p>
            {lostError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {lostError}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={getScoreBandVariant(lead.scoreBand)}>
              <Sparkles className="h-3 w-3" />
              {lead.scoreBand.toUpperCase()} • {lead.score}/100
            </Badge>
            {lead.scoreReasons.map((reason) => (
              <Badge key={reason} variant="outline" className="text-[11px]">
                {reason}
              </Badge>
            ))}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {SCORE_METHODOLOGY_LABEL}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          <Tag className="h-3.5 w-3.5 text-muted-foreground" />
          {lead.tags.map((t) => (
            <Badge key={t} variant="secondary" className="text-[11px]">
              #{t}
            </Badge>
          ))}
          <Input
            aria-label="Add tag"
            placeholder="Add tag..."
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleAddTag();
              }
            }}
            className="h-7 w-32 text-xs"
          />
        </div>
      </div>

      <LeadDetailTabs
        detail={detail}
        userRole={isAgent ? "agent" : "manager"}
        onOpenCostSheet={() => setCostSheetOpen(true)}
      />

      <MergeLeadDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        detail={detail}
      />

      <BookingWizardDialog
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        userRole={isAgent ? "agent" : "owner_admin"}
        leadPreset={{
          leadId: lead.id,
          leadName: lead.fullName ?? "Lead",
          projectId: lead.projectId,
        }}
        onBooked={() => {
          setWizardOpen(false);
          void detailQuery.refetch();
        }}
      />

      <CostSheetDialog
        open={costSheetOpen}
        onClose={() => setCostSheetOpen(false)}
        defaultLeadId={lead.id}
        defaultLeadName={lead.fullName ?? "Lead"}
      />

      <ShareWhatsappDialog
        open={shareWhatsappOpen}
        onOpenChange={setShareWhatsappOpen}
        defaultLeadId={lead.id}
        defaultLeadName={lead.fullName ?? "Lead"}
        projectId={lead.projectId ?? undefined}
      />
    </div>
  );
}
