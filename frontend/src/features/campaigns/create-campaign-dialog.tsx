"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/textarea";
import type { ProjectSummaryItem } from "@/lib/api-client";
import { useCreateCampaignMutation } from "./queries";

interface CreateCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: ProjectSummaryItem[];
}

export function CreateCampaignDialog({
  open,
  onOpenChange,
  projects,
}: CreateCampaignDialogProps) {
  const [name, setName] = useState("");
  const [utmKey, setUtmKey] = useState("");
  const [channel, setChannel] = useState<
    "meta" | "linkedin" | "google" | "offline" | "event" | "landing_page" | "whatsapp" | "referral"
  >("meta");
  const [objective, setObjective] = useState("Lead Generation");
  const [budgetInr, setBudgetInr] = useState("250000");
  const [projectId, setProjectId] = useState("");
  const [externalId, setExternalId] = useState("");
  const [localities, setLocalities] = useState("Devanahalli, Yelahanka");

  const createMutation = useCreateCampaignMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const budget = Number(budgetInr);
    if (!Number.isFinite(budget) || budget < 0) {
      toast.error("Enter a valid non-negative integer budget in rupees");
      return;
    }
    try {
      await createMutation.mutateAsync({
        name: name.trim(),
        utmKey: utmKey.trim().toLowerCase(),
        channel,
        objective: objective.trim(),
        budgetInr: Math.round(budget),
        targetLocalities: localities
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        projectId: projectId || null,
        externalId: externalId.trim() || null,
      });
      toast.success("Campaign created");
      setName("");
      setUtmKey("");
      setExternalId("");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create campaign");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New Marketing Campaign</DialogTitle>
          <DialogDescription>
            Each campaign gets a unique utm_key within the organisation so landing page
            and QR leads attribute automatically.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-foreground">Campaign Name</label>
            <Input
              required
              placeholder="e.g. Meta Plots Launch · East Bengaluru"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="font-medium text-foreground">Unique utm_key</label>
              <Input
                required
                placeholder="e.g. meta-east-launch-2026"
                value={utmKey}
                onChange={(e) => setUtmKey(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-foreground">Channel</label>
              <NativeSelect
                value={channel}
                onChange={(e) => setChannel(e.target.value as typeof channel)}
              >
                <option value="meta">Meta</option>
                <option value="google">Google Search</option>
                <option value="linkedin">LinkedIn</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="landing_page">Landing Page / QR</option>
                <option value="event">Property Event</option>
                <option value="offline">Offline</option>
                <option value="referral">Referral</option>
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="font-medium text-foreground">Objective</label>
              <Input
                required
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-foreground">Budget (INR)</label>
              <Input
                type="number"
                min={0}
                required
                value={budgetInr}
                onChange={(e) => setBudgetInr(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="font-medium text-foreground">Linked Project</label>
              <NativeSelect
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">All / Multi-project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                External Campaign ID (optional)
              </label>
              <Input
                placeholder="Meta / LinkedIn external ID"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-foreground">
              Target Localities (comma separated)
            </label>
            <Input
              value={localities}
              onChange={(e) => setLocalities(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create campaign"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
