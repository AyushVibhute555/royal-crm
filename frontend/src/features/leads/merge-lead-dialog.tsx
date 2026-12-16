"use client";

import { useState } from "react";
import { GitMerge } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DuplicateCandidateItem, LeadDetailResponse } from "@/lib/api-client";
import { formatStageLabel } from "./constants";
import { useLeadDuplicatesQuery, useMergeLeadMutation } from "./queries";

interface MergeLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: LeadDetailResponse;
}

type FieldChoice = "primary" | "duplicate";

export function MergeLeadDialog({
  open,
  onOpenChange,
  detail,
}: MergeLeadDialogProps) {
  const lead = detail.lead;
  const duplicatesQuery = useLeadDuplicatesQuery(lead.id, open);
  const mergeMutation = useMergeLeadMutation(lead.id);

  const [selectedDupId, setSelectedDupId] = useState<string | null>(null);
  const [choices, setChoices] = useState<{
    fullName: FieldChoice;
    locality: FieldChoice;
    phone: FieldChoice;
    email: FieldChoice;
    preferredLanguage: FieldChoice;
  }>({
    fullName: "primary",
    locality: "primary",
    phone: "primary",
    email: "primary",
    preferredLanguage: "primary",
  });

  const candidates = duplicatesQuery.data?.items ?? [];
  const restrictedWarning = duplicatesQuery.data?.restrictedWarning ?? null;
  const activeDup: DuplicateCandidateItem | undefined =
    candidates.find((c) => c.leadId === selectedDupId) ?? candidates[0];

  const handleMerge = async () => {
    if (!activeDup) return;
    try {
      await mergeMutation.mutateAsync({
        duplicateLeadId: activeDup.leadId,
        fieldChoices: choices,
      });
      toast.success("Leads merged and timelines combined");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Merge failed");
    }
  };

  const fields: Array<{
    key: keyof typeof choices;
    label: string;
    primaryVal: string;
    dupVal: string;
  }> = activeDup
    ? [
        {
          key: "fullName",
          label: "Full name",
          primaryVal: lead.fullName ?? "—",
          dupVal: activeDup.fullName ?? "—",
        },
        {
          key: "phone",
          label: "Phone",
          primaryVal: lead.contact.phone ?? lead.contact.maskedPhone ?? "—",
          dupVal: activeDup.phone ?? activeDup.maskedPhone ?? "—",
        },
        {
          key: "email",
          label: "Email",
          primaryVal: lead.contact.email ?? lead.contact.maskedEmail ?? "—",
          dupVal: activeDup.email ?? activeDup.maskedEmail ?? "—",
        },
        {
          key: "locality",
          label: "Locality",
          primaryVal: lead.locality ?? "—",
          dupVal: activeDup.locality ?? "—",
        },
        {
          key: "preferredLanguage",
          label: "Language",
          primaryVal: lead.preferredLanguage,
          dupVal: activeDup.preferredLanguage,
        },
      ]
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogTitle className="flex items-center gap-2">
          <GitMerge className="h-5 w-5 text-primary" />
          Merge Duplicate Lead
        </DialogTitle>
        <DialogDescription>
          Choose which field value to keep. Tasks, notes, events, visits, and tags
          from the duplicate will move into this lead cleanly.
        </DialogDescription>

        {duplicatesQuery.isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Scanning for exact &amp; fuzzy pg_trgm matches...
          </div>
        ) : candidates.length === 0 ? (
          <div className="space-y-2 py-8 text-center text-sm text-muted-foreground">
            {restrictedWarning && (
              <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs font-medium text-warning">
                {restrictedWarning}
              </p>
            )}
            <p>No accessible duplicate candidates detected for this lead.</p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Matching candidates ({candidates.length})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {candidates.map((cand) => {
                  const selected = cand.leadId === activeDup?.leadId;
                  return (
                    <button
                      key={cand.leadId}
                      type="button"
                      onClick={() => setSelectedDupId(cand.leadId)}
                      className={`rounded-md border p-3 text-left text-xs transition-colors ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {cand.fullName}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {cand.matchType.replace(/_/g, " ")} (
                          {Math.round(cand.similarityScore * 100)}%)
                        </Badge>
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        {cand.phone ?? cand.maskedPhone ?? "No phone"} •{" "}
                        {cand.locality ?? "No locality"} •{" "}
                        {formatStageLabel(cand.stage)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeDup && (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Field</th>
                      <th className="px-3 py-2 font-semibold">
                        Keep primary ({lead.fullName})
                      </th>
                      <th className="px-3 py-2 font-semibold">
                        Take duplicate ({activeDup.fullName})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {fields.map((f) => (
                      <tr key={f.key}>
                        <td className="px-3 py-2 font-medium text-muted-foreground">
                          {f.label}
                        </td>
                        <td className="px-3 py-2">
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="radio"
                              name={`merge-${f.key}`}
                              checked={choices[f.key] === "primary"}
                              onChange={() =>
                                setChoices((prev) => ({
                                  ...prev,
                                  [f.key]: "primary",
                                }))
                              }
                            />
                            <span className="font-mono">{f.primaryVal}</span>
                          </label>
                        </td>
                        <td className="px-3 py-2">
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="radio"
                              name={`merge-${f.key}`}
                              checked={choices[f.key] === "duplicate"}
                              onChange={() =>
                                setChoices((prev) => ({
                                  ...prev,
                                  [f.key]: "duplicate",
                                }))
                              }
                            />
                            <span className="font-mono">{f.dupVal}</span>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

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
                disabled={!activeDup || mergeMutation.isPending}
                onClick={() => void handleMerge()}
              >
                {mergeMutation.isPending ? "Merging..." : "Confirm merge"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
