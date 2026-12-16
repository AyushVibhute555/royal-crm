"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createBrowserApiClient } from "@/lib/api-client";

interface NewLeadsBannerProps {
  queryKeysToInvalidate: readonly (readonly unknown[])[];
  onAfterRefresh?: () => void;
}

export function NewLeadsBanner({
  queryKeysToInvalidate,
  onAfterRefresh,
}: NewLeadsBannerProps) {
  const qc = useQueryClient();
  const [sinceTs, setSinceTs] = useState<string>(() => new Date().toISOString());

  const sinceQuery = useQuery({
    queryKey: ["leads", "since", sinceTs],
    queryFn: async () => {
      const api = createBrowserApiClient();
      const { data, error } = await api.GET("/api/leads/since", {
        params: { query: { ts: sinceTs } },
      });
      if (error || !data) {
        return { count: 0, serverNow: sinceTs };
      }
      return data;
    },
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });

  const newCount = sinceQuery.data?.count ?? 0;
  if (newCount <= 0) {
    return null;
  }

  const handleRefresh = async () => {
    const nextSince = sinceQuery.data?.serverNow ?? new Date().toISOString();
    setSinceTs(nextSince);
    await Promise.all(
      queryKeysToInvalidate.map((key) =>
        qc.invalidateQueries({ queryKey: [...key] }),
      ),
    );
    onAfterRefresh?.();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-xs"
    >
      <div className="flex items-center gap-2 font-medium text-foreground">
        <Sparkles className="h-4 w-4 text-accent" />
        <span>
          {newCount === 1
            ? "1 new lead captured since you loaded this page"
            : `${newCount} new leads captured since you loaded this page`}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => void handleRefresh()}
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Refresh list
      </Button>
    </div>
  );
}
