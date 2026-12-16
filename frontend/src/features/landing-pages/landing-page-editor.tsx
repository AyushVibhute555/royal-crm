"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  Save,
  Smartphone,
  Tablet,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import type {
  CampaignItem,
  LandingPageContent,
  LandingPageDetailResponse,
  ProjectSummaryItem,
  PublicLandingRenderResponse,
  PublicLandingSettingsResponse,
} from "@/lib/api-client";
import { PublicLandingRenderer } from "./public-landing-renderer";
import {
  usePublishLandingPageMutation,
  useUnpublishLandingPageMutation,
  useUpdateLandingPageMutation,
} from "./queries";

interface LandingPageEditorProps {
  detail: LandingPageDetailResponse;
  projects: ProjectSummaryItem[];
  campaigns: CampaignItem[];
  publicSettings?: PublicLandingSettingsResponse;
  placeholderImages: LandingPageContent["hero"]["imageKey"][];
}

export function LandingPageEditor({
  detail,
  projects,
  campaigns,
  publicSettings,
  placeholderImages,
}: LandingPageEditorProps) {
  const [slug, setSlug] = useState(detail.slug);
  const [title, setTitle] = useState(detail.title);
  const [template, setTemplate] = useState(detail.template);
  const [language, setLanguage] = useState<"en" | "kn" | "hi">(
    (detail.language as "en" | "kn" | "hi") ?? "en",
  );
  const [projectId, setProjectId] = useState(detail.projectId ?? "");
  const [campaignId, setCampaignId] = useState(detail.campaignId ?? "");
  const [content, setContent] = useState<LandingPageContent>(detail.contentJson);
  const [editLangTab, setEditLangTab] = useState<"en" | "kn">("en");
  const [viewport, setViewport] = useState<"mobile" | "tablet" | "desktop">("mobile");
  const [confirmMode, setConfirmMode] = useState<"publish" | "unpublish" | null>(null);

  const updateMutation = useUpdateLandingPageMutation(detail.id);
  const publishMutation = usePublishLandingPageMutation(detail.id);
  const unpublishMutation = useUnpublishLandingPageMutation(detail.id);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === projectId) ?? null,
    [projects, projectId],
  );

  const previewRenderData: PublicLandingRenderResponse = useMemo(
    () => ({
      id: detail.id,
      slug,
      title,
      template,
      defaultLanguage: language,
      isPublished: detail.isPublished,
      isPreview: true,
      project: selectedProject
        ? {
            id: selectedProject.id,
            name: selectedProject.name,
            city: selectedProject.city,
            locality: selectedProject.locality,
            reraStatus: selectedProject.reraStatus,
            reraNumber: selectedProject.reraNumber,
            reraLine: detail.reraLine,
          }
        : null,
      campaignUtmKey:
        campaigns.find((c) => c.id === campaignId)?.utmKey ?? null,
      content,
      whatsappNumber: publicSettings?.publicWhatsappNumber ?? null,
      consentNotice: publicSettings?.consentNotice ?? {
        version: "v2026.01",
        enquiryText:
          "I authorise Royal Indian Realty to contact me regarding this enquiry.",
        marketingText:
          "Send me future project updates on WhatsApp (optional).",
        noticeHash: "preview",
      },
    }),
    [
      detail.id,
      detail.isPublished,
      detail.reraLine,
      slug,
      title,
      template,
      language,
      selectedProject,
      campaigns,
      campaignId,
      content,
      publicSettings,
    ],
  );

  const handleSaveDraft = async () => {
    try {
      await updateMutation.mutateAsync({
        slug,
        title,
        template,
        language,
        projectId: projectId || null,
        campaignId: campaignId || null,
        contentJson: content,
      });
      toast.success("Draft saved (live public page unchanged until Publish)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save draft");
    }
  };

  const handlePublishConfirm = async () => {
    try {
      await updateMutation.mutateAsync({
        slug,
        title,
        template,
        language,
        projectId: projectId || null,
        campaignId: campaignId || null,
        contentJson: content,
      });
      await publishMutation.mutateAsync();
      toast.success("Landing page published live");
      setConfirmMode(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to publish");
      setConfirmMode(null);
    }
  };

  const handleUnpublishConfirm = async () => {
    try {
      await unpublishMutation.mutateAsync();
      toast.success("Landing page unpublished");
      setConfirmMode(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to unpublish");
      setConfirmMode(null);
    }
  };

  const updateHeroField = (
    field: "eyebrow" | "headline" | "subheadline" | "ctaLabel",
    val: string,
  ) => {
    setContent((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        [field]: { ...prev.hero[field], [editLangTab]: val },
      },
    }));
  };

  const updateSectionField = (
    idx: number,
    field: "heading" | "body",
    val: string,
  ) => {
    setContent((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, i) =>
        i === idx
          ? { ...sec, [field]: { ...sec[field], [editLangTab]: val } }
          : sec,
      ),
    }));
  };

  const previewFrameWidth =
    viewport === "mobile"
      ? "max-w-[375px]"
      : viewport === "tablet"
        ? "max-w-[768px]"
        : "max-w-full";

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            <Badge variant={detail.isPublished ? "success" : "secondary"}>
              {detail.isPublished ? "Published" : "Draft only"}
            </Badge>
          </div>
          <div className="text-xs text-muted-foreground">
            Public URL: <code>/lp/{slug}</code> • Edits do not affect live
            visitors until Publish
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/landing-pages/${detail.id}/preview`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
          >
            <Eye className="h-3.5 w-3.5" />
            Full Preview
          </Link>
          {detail.isPublished && (
            <Link
              href={`/lp/${detail.slug}`}
              target="_blank"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Live
            </Link>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={updateMutation.isPending}
            onClick={() => void handleSaveDraft()}
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </Button>
          {detail.isPublished && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmMode("unpublish")}
            >
              Unpublish
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => setConfirmMode("publish")}
          >
            <Globe className="h-3.5 w-3.5" />
            Publish
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form editor */}
        <div className="space-y-4 text-xs xl:col-span-5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="font-medium">Slug (a-z, 0-9, -)</label>
              <Input value={slug} onChange={(e) => setSlug(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="font-medium">Template</label>
              <NativeSelect
                value={template}
                onChange={(e) => setTemplate(e.target.value as typeof template)}
              >
                <option value="plotted_layout">Plotted Layout</option>
                <option value="farm_land">Farm Land</option>
                <option value="nri_investor">NRI Investor</option>
              </NativeSelect>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium">Internal / Page Title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="space-y-1">
              <label className="font-medium">Project (RERA line)</label>
              <NativeSelect
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <label className="font-medium">Default Campaign</label>
              <NativeSelect
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                <option value="">None</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.utmKey}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <label className="font-medium">Default Language</label>
              <NativeSelect
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as "en" | "kn" | "hi")
                }
              >
                <option value="en">English (EN)</option>
                <option value="kn">Kannada (KN)</option>
              </NativeSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="font-medium">Artwork Placeholder</label>
              <NativeSelect
                value={content.hero.imageKey}
                onChange={(e) =>
                  setContent((p) => ({
                    ...p,
                    hero: {
                      ...p.hero,
                      imageKey: e.target
                        .value as LandingPageContent["hero"]["imageKey"],
                    },
                  }))
                }
              >
                {placeholderImages.map((img) => (
                  <option key={img} value={img}>
                    {img}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <label className="font-medium">Theme Accent</label>
              <NativeSelect
                value={content.themeAccent}
                onChange={(e) =>
                  setContent((p) => ({
                    ...p,
                    themeAccent: e.target
                      .value as LandingPageContent["themeAccent"],
                  }))
                }
              >
                <option value="emerald">Emerald Estate</option>
                <option value="amber">Harvest Amber</option>
                <option value="slate">Heritage Slate</option>
              </NativeSelect>
            </div>
          </div>

          {/* Language editor tabs */}
          <div className="rounded-md border border-border p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setEditLangTab("en")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    editLangTab === "en"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  English (EN)
                </button>
                <button
                  type="button"
                  onClick={() => setEditLangTab("kn")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    editLangTab === "kn"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  Kannada (ಕನ್ನಡ)
                </button>
              </div>
              {editLangTab === "kn" && (
                <Badge variant="warning">Needs native-speaker review</Badge>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-medium">Hero Eyebrow ({editLangTab.toUpperCase()})</label>
              <Input
                value={content.hero.eyebrow[editLangTab]}
                onChange={(e) => updateHeroField("eyebrow", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium">Hero Headline ({editLangTab.toUpperCase()})</label>
              <Input
                value={content.hero.headline[editLangTab]}
                onChange={(e) => updateHeroField("headline", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium">Hero Subheadline ({editLangTab.toUpperCase()})</label>
              <Textarea
                rows={2}
                value={content.hero.subheadline[editLangTab]}
                onChange={(e) => updateHeroField("subheadline", e.target.value)}
              />
            </div>

            {content.sections.map((sec, idx) => (
              <div
                key={sec.id}
                className="space-y-2 rounded border border-border bg-muted/20 p-2.5"
              >
                <div className="font-semibold text-muted-foreground uppercase text-[10px]">
                  Section {idx + 1}: {sec.type}
                </div>
                <Input
                  aria-label={`Section ${idx + 1} heading`}
                  value={sec.heading[editLangTab]}
                  onChange={(e) =>
                    updateSectionField(idx, "heading", e.target.value)
                  }
                />
                <Textarea
                  aria-label={`Section ${idx + 1} body`}
                  rows={2}
                  value={sec.body[editLangTab]}
                  onChange={(e) =>
                    updateSectionField(idx, "body", e.target.value)
                  }
                />
              </div>
            ))}
          </div>
        </div>

        {/* Live Responsive Preview (uses the exact shared renderer) */}
        <div className="space-y-2 xl:col-span-7">
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
            <span className="font-medium text-foreground">
              Live Draft Preview (Shared Public Renderer)
            </span>
            <div className="inline-flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant={viewport === "mobile" ? "secondary" : "ghost"}
                onClick={() => setViewport("mobile")}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Mobile
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewport === "tablet" ? "secondary" : "ghost"}
                onClick={() => setViewport("tablet")}
              >
                <Tablet className="h-3.5 w-3.5" />
                Tablet
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewport === "desktop" ? "secondary" : "ghost"}
                onClick={() => setViewport("desktop")}
              >
                <Monitor className="h-3.5 w-3.5" />
                Desktop
              </Button>
            </div>
          </div>

          <div className="flex justify-center rounded-lg border border-border bg-muted/30 p-3">
            <div
              className={`w-full overflow-hidden rounded-lg border border-border bg-white shadow-sm ${previewFrameWidth}`}
            >
              <div className="max-h-[680px] overflow-y-auto">
                <PublicLandingRenderer data={previewRenderData} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Publish / Unpublish */}
      <Dialog
        open={confirmMode !== null}
        onOpenChange={(open) => !open && setConfirmMode(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              {confirmMode === "publish"
                ? "Publish landing page live?"
                : "Unpublish landing page?"}
            </DialogTitle>
            <DialogDescription>
              {confirmMode === "publish"
                ? `This saves your draft and makes /lp/${slug} publicly visible. Registered projects must have a valid RERA number.`
                : `Unpublishing hides /lp/${slug} with 404 for new visitors. Note: public CDN caches expire within ~60 seconds.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmMode(null)}
            >
              Cancel
            </Button>
            {confirmMode === "publish" ? (
              <Button
                type="button"
                disabled={publishMutation.isPending}
                onClick={() => void handlePublishConfirm()}
              >
                {publishMutation.isPending ? "Publishing..." : "Confirm Publish"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                disabled={unpublishMutation.isPending}
                onClick={() => void handleUnpublishConfirm()}
              >
                {unpublishMutation.isPending
                  ? "Unpublishing..."
                  : "Confirm Unpublish"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
