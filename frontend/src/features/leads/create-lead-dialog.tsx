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
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import type { LeadOptionsResponse } from "@/lib/api-client";
import {
  BUYER_TYPES,
  LEAD_SOURCES,
  PREFERRED_LANGUAGES,
} from "./constants";
import { useCreateLeadMutation } from "./queries";

interface CreateLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options?: LeadOptionsResponse;
  isAgent: boolean;
  onCreated: (leadId: string) => void;
}

export function CreateLeadDialog({
  open,
  onOpenChange,
  options,
  isAgent,
  onCreated,
}: CreateLeadDialogProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [locality, setLocality] = useState("");
  const [projectId, setProjectId] = useState("");
  const [source, setSource] = useState("landing_page");
  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [buyerType, setBuyerType] = useState("end_user");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [note, setNote] = useState("");

  const createMutation = useCreateLeadMutation();

  const resetForm = () => {
    setFullName("");
    setPhone("");
    setEmail("");
    setLocality("");
    setProjectId("");
    setSource("landing_page");
    setPreferredLanguage("en");
    setBuyerType("end_user");
    setBudgetMin("");
    setBudgetMax("");
    setOwnerId("");
    setNote("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error("Enter the buyer's full name");
      return;
    }

    try {
      const res = await createMutation.mutateAsync({
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        locality: locality.trim() || null,
        projectId: projectId || null,
        source: source as never,
        preferredLanguage: preferredLanguage as never,
        buyerType: buyerType as never,
        budgetMinInr: budgetMin ? Number(budgetMin) : null,
        budgetMaxInr: budgetMax ? Number(budgetMax) : null,
        ownerId: !isAgent && ownerId ? ownerId : null,
        note: note.trim() || null,
      });

      if (res.duplicateWarning) {
        toast.warning(res.duplicateWarning);
      } else if (res.deduplicated) {
        toast.info("Existing buyer matched — logged a Re-enquired event");
      } else {
        toast.success("Lead created");
      }
      resetForm();
      onOpenChange(false);
      onCreated(res.item.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create lead");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>New Lead</DialogTitle>
        <DialogDescription>
          Matching phone numbers or emails automatically attach a re-enquiry event
          instead of creating a duplicate.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="lead-full-name">Full name *</Label>
              <Input
                id="lead-full-name"
                required
                placeholder="e.g. Rajeshwari Patil"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-phone">Mobile number (+91 default)</Label>
              <Input
                id="lead-phone"
                placeholder="e.g. 9845012345"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-email">Email</Label>
              <Input
                id="lead-email"
                type="email"
                placeholder="buyer@example.invalid"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-locality">Locality</Label>
              <Input
                id="lead-locality"
                placeholder="e.g. Devanahalli, Yelahanka"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-project">Project interest</Label>
              <NativeSelect
                id="lead-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">General / undecided</option>
                {(options?.projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.city})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-source">Lead source</Label>
              <NativeSelect
                id="lead-source"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-language">Preferred language</Label>
              <NativeSelect
                id="lead-language"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
              >
                {PREFERRED_LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-buyer-type">Buyer type</Label>
              <NativeSelect
                id="lead-buyer-type"
                value={buyerType}
                onChange={(e) => setBuyerType(e.target.value)}
              >
                {BUYER_TYPES.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-budget-min">Min budget (INR)</Label>
              <Input
                id="lead-budget-min"
                type="number"
                min={0}
                placeholder="4000000"
                value={budgetMin}
                onChange={(e) => setBudgetMin(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="lead-budget-max">Max budget (INR)</Label>
              <Input
                id="lead-budget-max"
                type="number"
                min={0}
                placeholder="7500000"
                value={budgetMax}
                onChange={(e) => setBudgetMax(e.target.value)}
              />
            </div>

            {!isAgent && (
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="lead-owner">Assign advisor</Label>
                <NativeSelect
                  id="lead-owner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                >
                  <option value="">Assign to me</option>
                  {(options?.owners ?? [])
                    .filter((o) => o.role !== "marketing")
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.role})
                      </option>
                    ))}
                </NativeSelect>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="lead-initial-note">Initial advisor note</Label>
            <Textarea
              id="lead-initial-note"
              placeholder="Plot size preference, east/north facing, weekend visit..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Saving..." : "Save lead"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
