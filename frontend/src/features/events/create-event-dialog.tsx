"use client";

import { useState } from "react";
import { CalendarHeart } from "lucide-react";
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
import { NativeSelect } from "@/components/ui/textarea";
import { useCampaignsListQuery } from "@/features/campaigns/queries";
import { useProjectsListQuery } from "@/features/inventory/queries";
import { useCreateEventMutation } from "./queries";

export function CreateEventDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createEvent = useCreateEventMutation();
  const projectsQuery = useProjectsListQuery();
  const campaignsQuery = useCampaignsListQuery();

  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [startsAt, setStartsAt] = useState(() => {
    const nextSat = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return `${nextSat.toISOString().slice(0, 10)}T10:30`;
  });
  const [capacity, setCapacity] = useState("120");
  const [budgetInr, setBudgetInr] = useState("250000");
  const [projectId, setProjectId] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [createLandingPage, setCreateLandingPage] = useState(true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !venue.trim() || !city.trim()) {
      toast.error("Title, venue, and city are required");
      return;
    }

    try {
      const res = await createEvent.mutateAsync({
        title: title.trim(),
        venue: venue.trim(),
        city: city.trim(),
        startsAt: new Date(`${startsAt}:00+05:30`).toISOString(),
        capacity: Number(capacity) || 100,
        budgetInr: Number(budgetInr) || 0,
        projectId: projectId || null,
        campaignId: campaignId || null,
        createLandingPage,
      });

      toast.success(
        res.landingPageAutoCreated
          ? res.landingPagePublished
            ? "Event created with live registration landing page"
            : res.landingPageNote ?? "Event created (landing page saved as draft)"
          : "Event created",
      );
      setTitle("");
      setVenue("");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create event");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarHeart className="h-4 w-4 text-primary" />
            Create Event / Property Expo
          </DialogTitle>
          <DialogDescription>
            Launch an exhibition or investor meetup with check-in QR codes and an optional RSVP landing page.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="event-title-input">Event Title</Label>
            <Input
              id="event-title-input"
              placeholder="Nandi Foothills Villa Plot Showcase"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="event-venue-input">Venue</Label>
              <Input
                id="event-venue-input"
                placeholder="JW Marriott Lavelle Road"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="event-city-input">City</Label>
              <Input
                id="event-city-input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="event-start-input">Starts At (IST)</Label>
              <Input
                id="event-start-input"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="event-capacity-input">Capacity</Label>
              <Input
                id="event-capacity-input"
                type="number"
                min={1}
                max={5000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="event-budget-input">Budget (₹ INR)</Label>
              <Input
                id="event-budget-input"
                type="number"
                min={0}
                value={budgetInr}
                onChange={(e) => setBudgetInr(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="event-project-select">Project (optional)</Label>
              <NativeSelect
                id="event-project-select"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">All / Multiple Projects</option>
                {(projectsQuery.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="event-campaign-select">Linked Campaign (optional)</Label>
              <NativeSelect
                id="event-campaign-select"
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                <option value="">None</option>
                {(campaignsQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={createLandingPage}
              onChange={(e) => setCreateLandingPage(e.target.checked)}
            />
            <span>
              Auto-create linked RSVP landing page (respects RERA guard on registered projects)
            </span>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createEvent.isPending}>
              {createEvent.isPending ? "Creating..." : "Create Event"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
