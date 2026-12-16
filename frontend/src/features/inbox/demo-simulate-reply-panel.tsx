"use client";

import { useState } from "react";
import { FlaskConical, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useInboxConversationsQuery,
  useSimulateCustomerReplyMutation,
} from "./queries";

export function DemoSimulateReplyPanel() {
  const convQuery = useInboxConversationsQuery({ scope: "all", limit: 40 });
  const simMutation = useSimulateCustomerReplyMutation();
  const [conversationId, setConversationId] = useState("");
  const [language, setLanguage] = useState<"en" | "kn" | "hi" | "hinglish">("en");
  const [customBody, setCustomBody] = useState("");

  const items = convQuery.data?.items ?? [];
  const activeId = conversationId || items[0]?.id || "";

  const handleSimulate = async () => {
    if (!activeId) {
      toast.error("Select a conversation first");
      return;
    }
    try {
      await simMutation.mutateAsync({
        conversationId: activeId,
        language,
        ...(customBody.trim() ? { body: customBody.trim() } : {}),
      });
      setCustomBody("");
      toast.success(
        `Simulated ${language.toUpperCase()} customer reply logged in Inbox`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Simulation failed");
    }
  };

  return (
    <Card className="border-amber-300/80 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="size-4 text-amber-700 dark:text-amber-300" />
            Inbox Customer Reply Simulator
          </CardTitle>
          <Badge
            variant="secondary"
            className="border border-amber-400 bg-amber-100 text-amber-950"
          >
            Simulated
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {convQuery.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="demo-sim-conv">Conversation</Label>
              <select
                id="demo-sim-conv"
                className="h-8 w-full rounded border border-input bg-background px-2"
                value={activeId}
                onChange={(e) => setConversationId(e.target.value)}
              >
                {items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.leadName ?? c.contact.fullName} ({c.channel})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="demo-sim-lang">Script Language</Label>
              <select
                id="demo-sim-lang"
                className="h-8 w-full rounded border border-input bg-background px-2"
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as typeof language)
                }
              >
                <option value="en">English (EN)</option>
                <option value="kn">Kannada (KN)</option>
                <option value="hi">Hindi (HI)</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="demo-sim-body">Custom Reply (optional)</Label>
              <Input
                id="demo-sim-body"
                className="h-8 text-xs"
                placeholder="Uses realistic scripted reply if blank"
                value={customBody}
                onChange={(e) => setCustomBody(e.target.value)}
              />
            </div>
          </div>
        )}

        <Button
          type="button"
          size="sm"
          disabled={!activeId || simMutation.isPending}
          onClick={() => void handleSimulate()}
          data-testid="demo-control-simulate-reply-btn"
        >
          <FlaskConical className="mr-1.5 size-3.5" />
          {simMutation.isPending
            ? "Simulating..."
            : "Simulate customer reply (Simulated)"}
        </Button>
      </CardContent>
    </Card>
  );
}
