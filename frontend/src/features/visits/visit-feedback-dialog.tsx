"use client";

import { useState } from "react";
import { MessageSquarePlus, Star } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { useCreateVisitFeedbackMutation } from "./queries";

export function VisitFeedbackDialog({
  visitId,
  leadName,
  open,
  onOpenChange,
}: {
  visitId: string | null;
  leadName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const feedbackMutation = useCreateVisitFeedbackMutation();
  const [rating, setRating] = useState(4);
  const [interestLevel, setInterestLevel] = useState<"high" | "medium" | "low">("high");
  const [notes, setNotes] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitId) return;
    try {
      await feedbackMutation.mutateAsync({
        id: visitId,
        body: {
          rating,
          interestLevel,
          notes: notes.trim() || undefined,
        },
      });
      toast.success("Post-visit feedback logged");
      setNotes("");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save feedback");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-primary" />
            Post-Visit Buyer Feedback
          </DialogTitle>
          <DialogDescription>
            Record {leadName}&apos;s plot interest, corner-plot preference, and follow-up sentiment.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Site Experience Rating</Label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  type="button"
                  aria-label={`Rate ${num} stars`}
                  onClick={() => setRating(num)}
                  className={`flex h-9 w-9 items-center justify-center rounded-md border transition-colors ${
                    num <= rating
                      ? "border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                      : "border-border bg-background text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <Star className={`h-4 w-4 ${num <= rating ? "fill-current" : ""}`} />
                </button>
              ))}
              <span className="ml-2 text-xs font-medium text-muted-foreground">
                {rating} / 5
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="feedback-interest-select">Buying Interest Level</Label>
            <NativeSelect
              id="feedback-interest-select"
              value={interestLevel}
              onChange={(e) =>
                setInterestLevel(e.target.value as "high" | "medium" | "low")
              }
            >
              <option value="high">High — ready to shortlist / hold</option>
              <option value="medium">Medium — evaluating options</option>
              <option value="low">Low — budget or location mismatch</option>
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="feedback-notes-textarea">Advisor Observations</Label>
            <Textarea
              id="feedback-notes-textarea"
              rows={3}
              placeholder="Liked east-facing corner plot B-14; requested family visit Sunday."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
            <Button type="submit" disabled={feedbackMutation.isPending}>
              {feedbackMutation.isPending ? "Saving..." : "Save Feedback"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
