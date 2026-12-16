"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/textarea";
import type { CampaignItem } from "@/lib/api-client";
import { PUBLIC_APP_URL } from "@/lib/env";

interface UtmBuilderCardProps {
  campaigns: CampaignItem[];
  defaultUtmCampaign?: string;
  landingSlugs?: string[];
}

export function UtmBuilderCard({
  campaigns,
  defaultUtmCampaign,
  landingSlugs = [
    "royal-greens-devanahalli",
    "royal-farms-nri-estates",
    "royal-heritage-mysuru",
    "royal-meadows-gadag",
  ],
}: UtmBuilderCardProps) {
  const [slug, setSlug] = useState(landingSlugs[0] ?? "royal-greens-devanahalli");
  const [utmSource, setUtmSource] = useState("meta");
  const [utmMedium, setUtmMedium] = useState("paid_social");
  const [utmCampaign, setUtmCampaign] = useState(
    defaultUtmCampaign ?? campaigns[0]?.utmKey ?? "meta-royal-greens",
  );
  const [utmContent, setUtmContent] = useState("");
  const [utmTerm, setUtmTerm] = useState("");
  const [copied, setCopied] = useState(false);

  const generatedUrl = useMemo(() => {
    const base = PUBLIC_APP_URL.replace(/\/+$/, "");
    const url = new URL(`${base}/lp/${slug}`);
    if (utmSource.trim()) url.searchParams.set("utm_source", utmSource.trim());
    if (utmMedium.trim()) url.searchParams.set("utm_medium", utmMedium.trim());
    if (utmCampaign.trim()) url.searchParams.set("utm_campaign", utmCampaign.trim());
    if (utmContent.trim()) url.searchParams.set("utm_content", utmContent.trim());
    if (utmTerm.trim()) url.searchParams.set("utm_term", utmTerm.trim());
    return url.toString();
  }, [slug, utmSource, utmMedium, utmCampaign, utmContent, utmTerm]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      toast.success("Tracking link copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Unable to copy to clipboard");
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-foreground">
            UTM Tracking Link Builder
          </h2>
        </div>
        <span className="text-[11px] text-muted-foreground">
          Matches campaign utm_key on submission
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <NativeSelect
          aria-label="Target landing page slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
        >
          {landingSlugs.map((s) => (
            <option key={s} value={s}>
              /lp/{s}
            </option>
          ))}
        </NativeSelect>

        <Input
          aria-label="utm_source"
          placeholder="utm_source (meta, qr)"
          value={utmSource}
          onChange={(e) => setUtmSource(e.target.value)}
        />
        <Input
          aria-label="utm_medium"
          placeholder="utm_medium (paid_social, cpc)"
          value={utmMedium}
          onChange={(e) => setUtmMedium(e.target.value)}
        />

        {campaigns.length > 0 ? (
          <NativeSelect
            aria-label="utm_campaign key"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
          >
            {campaigns.map((c) => (
              <option key={c.id} value={c.utmKey}>
                {c.utmKey}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <Input
            aria-label="utm_campaign key"
            placeholder="utm_campaign"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
          />
        )}

        <Input
          aria-label="utm_content"
          placeholder="utm_content (creative)"
          value={utmContent}
          onChange={(e) => setUtmContent(e.target.value)}
        />
        <Input
          aria-label="utm_term"
          placeholder="utm_term (keyword)"
          value={utmTerm}
          onChange={(e) => setUtmTerm(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2.5 sm:flex-row sm:items-center sm:justify-between">
        <code className="break-all text-xs text-foreground">{generatedUrl}</code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={() => void handleCopy()}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-success" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy UTM URL
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
