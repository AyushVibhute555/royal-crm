"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { useProjectsListQuery } from "@/features/inventory/queries";
import { useLeadOptionsQuery, useLeadsListQuery } from "@/features/leads/queries";
import { useCreateVisitMutation } from "./queries";

const SLOTS = [
  "Morning 10:00 AM",
  "Afternoon 02:30 PM",
  "Evening 04:30 PM",
] as const;

const PICKUP_POINTS = [
  "Koramangala",
  "Indiranagar",
  "Whitefield",
  "Hebbal",
  "Electronic City",
  "Direct to Site",
] as const;

export function ScheduleVisitDialog({
  open,
  onOpenChange,
  defaultLeadId,
  defaultLeadName,
  defaultProjectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLeadId?: string;
  defaultLeadName?: string;
  defaultProjectId?: string | null;
}) {
  const createVisit = useCreateVisitMutation();
  const projectsQuery = useProjectsListQuery();
  const optionsQuery = useLeadOptionsQuery();
  const leadsQuery = useLeadsListQuery({
    page: 1,
    pageSize: 50,
    sortBy: "createdAt",
    sortDir: "desc",
  });

  const [leadId, setLeadId] = useState(defaultLeadId ?? "");
  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [visitDate, setVisitDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [slotLabel, setSlotLabel] = useState<string>(SLOTS[0]);
  const [pickupPoint, setPickupPoint] = useState<string>(PICKUP_POINTS[0]);
  const [capacity, setCapacity] = useState("4");
  const [assignedToId, setAssignedToId] = useState("");
  const [groupTripId, setGroupTripId] = useState("");
  const [vehicleNotes, setVehicleNotes] = useState("");

  const effectiveLeadId = defaultLeadId || leadId || leadsQuery.data?.items[0]?.id || "";
  const effectiveProjectId = projectId || projectsQuery.data?.items[0]?.id || "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveLeadId || !effectiveProjectId) {
      toast.error("Select both a lead and a project");
      return;
    }

    const hour =
      slotLabel.includes("10:00")
        ? "10:00:00"
        : slotLabel.includes("02:30")
          ? "14:30:00"
          : "16:30:00";
    const scheduledAt = new Date(`${visitDate}T${hour}+05:30`).toISOString();

    try {
      await createVisit.mutateAsync({
        leadId: effectiveLeadId,
        projectId: effectiveProjectId,
        scheduledAt,
        slotLabel,
        capacity: Number(capacity) || 4,
        pickupPoint,
        assignedToId: assignedToId || undefined,
        groupTripId: groupTripId.trim() || undefined,
        vehicleNotes: vehicleNotes.trim() || undefined,
      });
      toast.success("Site visit scheduled");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not schedule visit");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-primary" />
            Schedule Site Visit
          </DialogTitle>
          <DialogDescription>
            Reserve a slot with pickup logistics and driver/advisor allocation.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {defaultLeadId && defaultLeadName ? (
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Buyer: </span>
              <span className="font-semibold text-foreground">{defaultLeadName}</span>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="visit-lead-select">Buyer Lead</Label>
              <NativeSelect
                id="visit-lead-select"
                value={effectiveLeadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                {(leadsQuery.data?.items ?? []).map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.fullName} ({lead.locality ?? "Bengaluru"})
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="visit-project-select">Project</Label>
              <NativeSelect
                id="visit-project-select"
                value={effectiveProjectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                {(projectsQuery.data?.items ?? []).map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="visit-date-input">Visit Date (IST)</Label>
              <Input
                id="visit-date-input"
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="visit-slot-select">Slot</Label>
              <NativeSelect
                id="visit-slot-select"
                value={slotLabel}
                onChange={(e) => setSlotLabel(e.target.value)}
              >
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="visit-pickup-select">Pickup Point</Label>
              <NativeSelect
                id="visit-pickup-select"
                value={pickupPoint}
                onChange={(e) => setPickupPoint(e.target.value)}
              >
                {PICKUP_POINTS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="visit-capacity-input">Slot Capacity</Label>
              <Input
                id="visit-capacity-input"
                type="number"
                min={1}
                max={50}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="visit-advisor-select">Advisor (optional)</Label>
              <NativeSelect
                id="visit-advisor-select"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
              >
                <option value="">Lead owner</option>
                {(optionsQuery.data?.owners ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="visit-group-input">Group Trip Tag</Label>
              <Input
                id="visit-group-input"
                placeholder="e.g. GRP-SAT-AM"
                value={groupTripId}
                onChange={(e) => setGroupTripId(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="visit-vehicle-notes">Vehicle / Coordinator Notes</Label>
            <Textarea
              id="visit-vehicle-notes"
              rows={2}
              placeholder="Innova Crysta KA-05-MJ-4812, water bottles ready..."
              value={vehicleNotes}
              onChange={(e) => setVehicleNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createVisit.isPending}>
              {createVisit.isPending ? "Scheduling..." : "Confirm Visit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
