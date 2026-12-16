"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageSquareShare } from "lucide-react";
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
import { useLeadsListQuery } from "@/features/leads/queries";
import { useShareBrochureOnWhatsappMutation } from "./queries";

export function ShareWhatsappDialog({
  open,
  onOpenChange,
  defaultLeadId,
  defaultLeadName,
  projectId,
  plotLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLeadId?: string;
  defaultLeadName?: string;
  projectId?: string;
  plotLabel?: string;
}) {
  const [search, setSearch] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [language, setLanguage] = useState<"en" | "kn">("en");

  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 20,
    q: search.trim() || undefined,
    sortBy: "lastActivityAt",
    sortDir: "desc",
  });

  const shareMutation = useShareBrochureOnWhatsappMutation();
  const effectiveLeadId = defaultLeadId ?? selectedLeadId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveLeadId) {
      toast.error("Select an accessible buyer lead first");
      return;
    }
    try {
      const res = await shareMutation.mutateAsync({
        leadId: effectiveLeadId,
        ...(projectId ? { projectId } : {}),
        ...(plotLabel ? { plotLabel } : {}),
        language,
      });
      toast.success(
        res.message.status === "failed"
          ? `Dispatch recorded as failed: ${res.message.errorMessage ?? "Check WhatsApp configuration"}`
          : `Brochure template dispatched (${res.message.isSimulated ? "Simulated" : "Live"})`,
        {
          action: (
            <Link
              href={`/inbox?conversationId=${res.conversationId}`}
              className="rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground"
            >
              Open Inbox
            </Link>
          ),
        },
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not share brochure on WhatsApp",
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2">
          <MessageSquareShare className="size-4 text-primary" />
          Share Brochure on WhatsApp
        </DialogTitle>
        <DialogDescription>
          Dispatches the approved Brochure &amp; Layout Share template with automatic RERA footer and consent verification.
          {plotLabel ? ` Highlights ${plotLabel}.` : ""}
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {defaultLeadId ? (
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Recipient lead: </span>
              <span className="font-semibold text-foreground">
                {defaultLeadName ?? "Selected lead"}
              </span>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor="wa-share-lead-search">Search accessible lead</Label>
                <Input
                  id="wa-share-lead-search"
                  placeholder="Search name, locality..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wa-share-lead-select">Buyer lead *</Label>
                <NativeSelect
                  id="wa-share-lead-select"
                  value={selectedLeadId}
                  onChange={(e) => setSelectedLeadId(e.target.value)}
                >
                  <option value="">Choose lead...</option>
                  {(leadsQuery.data?.items ?? []).map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.fullName} • {lead.locality ?? "Bengaluru"}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </>
          )}

          <div className="space-y-1">
            <Label htmlFor="wa-share-language">Template language</Label>
            <NativeSelect
              id="wa-share-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as "en" | "kn")}
            >
              <option value="en">English (Utility Brochure)</option>
              <option value="kn">Kannada [needs native-speaker review]</option>
            </NativeSelect>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={shareMutation.isPending || !effectiveLeadId}
              data-testid="confirm-share-brochure-wa-btn"
            >
              {shareMutation.isPending ? "Sending..." : "Send on WhatsApp"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
