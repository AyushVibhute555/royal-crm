"use client";

import { useState } from "react";
import {
  AlertCircle,
  Edit3,
  ExternalLink,
  Plus,
  QrCode,
  Settings2,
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
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { useCampaignsListQuery } from "@/features/campaigns/queries";
import { useProjectsListQuery } from "@/features/inventory/queries";
import type { LandingPageSummaryItem } from "@/lib/api-client";
import { formatNumberIN } from "@/lib/format";
import { LandingPageEditor } from "./landing-page-editor";
import { QrCodeDialog } from "./qr-dialog";
import {
  buildBlankLandingContent,
  useCreateLandingPageMutation,
  useLandingPageDetailQuery,
  useLandingPagesListQuery,
  usePublicLandingSettingsQuery,
  useUpdatePublicLandingSettingsMutation,
} from "./queries";

export function LandingPagesWorkspace() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [qrItem, setQrItem] = useState<LandingPageSummaryItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // New page form
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newTemplate, setNewTemplate] = useState<
    "plotted_layout" | "farm_land" | "nri_investor"
  >("plotted_layout");
  const [newProjectId, setNewProjectId] = useState("");
  const [newCampaignId, setNewCampaignId] = useState("");

  // Settings form
  const settingsQuery = usePublicLandingSettingsQuery();
  const [waNumber, setWaNumber] = useState<string>("");
  const [noticeVersion, setNoticeVersion] = useState<string>("");
  const [enquiryNotice, setEnquiryNotice] = useState<string>("");
  const [marketingNotice, setMarketingNotice] = useState<string>("");

  const listQuery = useLandingPagesListQuery();
  const detailQuery = useLandingPageDetailQuery(selectedId);
  const projectsQuery = useProjectsListQuery();
  const campaignsQuery = useCampaignsListQuery();
  const createMutation = useCreateLandingPageMutation();
  const updateSettingsMutation = useUpdatePublicLandingSettingsMutation();

  const items = listQuery.data?.items ?? [];
  const projects = projectsQuery.data?.items ?? [];
  const campaigns = campaignsQuery.data?.items ?? [];
  const placeholderImages = listQuery.data?.placeholderImages ?? [
    "hero-plotted-layout",
    "hero-farm-land",
    "hero-nri-investor",
  ];

  const handleOpenSettings = () => {
    setWaNumber(settingsQuery.data?.publicWhatsappNumber ?? "");
    setNoticeVersion(settingsQuery.data?.consentNotice.version ?? "v2026.01");
    setEnquiryNotice(settingsQuery.data?.consentNotice.enquiryText ?? "");
    setMarketingNotice(settingsQuery.data?.consentNotice.marketingText ?? "");
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateSettingsMutation.mutateAsync({
        publicWhatsappNumber: waNumber.trim() ? waNumber.trim() : null,
        consentVersion: noticeVersion.trim(),
        enquiryNoticeText: enquiryNotice.trim(),
        marketingNoticeText: marketingNotice.trim(),
      });
      toast.success("Public WhatsApp & consent notice updated");
      setSettingsOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    }
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createMutation.mutateAsync({
        slug: newSlug.trim().toLowerCase(),
        title: newTitle.trim(),
        template: newTemplate,
        language: "en",
        projectId: newProjectId || null,
        campaignId: newCampaignId || null,
        contentJson: buildBlankLandingContent(),
      });
      toast.success("Draft landing page created");
      setCreateOpen(false);
      setNewTitle("");
      setNewSlug("");
      setSelectedId(created.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create page");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            Landing Pages &amp; Lead Capture
          </h1>
          <p className="text-sm text-muted-foreground">
            Structured bilingual (EN/KN) microsites, draft vs published snapshots,
            QR code generator, and conversion analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleOpenSettings}
          >
            <Settings2 className="h-4 w-4" />
            WhatsApp &amp; Consent Settings
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Landing Page
          </Button>
        </div>
      </div>

      {/* Pages Table */}
      <div className="rounded-lg border border-border bg-card">
        {listQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : listQuery.isError ? (
          <div className="flex items-center gap-2 p-4 text-sm text-destructive">
            <AlertCircle className="h-4 w-4" />
            {listQuery.error.message}
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No landing pages yet. Create your first structured microsite.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Page &amp; Slug</th>
                  <th className="px-4 py-2.5 font-medium">Template</th>
                  <th className="px-4 py-2.5 font-medium">Project / Campaign</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Views</th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Submissions
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">Conv %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((lp) => (
                  <tr
                    key={lp.id}
                    className={
                      selectedId === lp.id
                        ? "bg-accent-soft/40"
                        : "hover:bg-muted/30"
                    }
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-foreground">
                        {lp.title}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        /lp/{lp.slug}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="outline">{lp.template}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-foreground">
                        {lp.projectName ?? "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {lp.campaignUtmKey ?? "No default campaign"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={lp.isPublished ? "success" : "secondary"}>
                        {lp.isPublished ? "Published" : "Draft"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatNumberIN(lp.viewsCount)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                      {formatNumberIN(lp.submissionsCount)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {lp.conversionRatePct !== null
                        ? `${lp.conversionRatePct}%`
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setQrItem(lp)}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            selectedId === lp.id ? "default" : "secondary"
                          }
                          onClick={() => setSelectedId(lp.id)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {lp.isPublished && (
                          <Link
                            href={`/lp/${lp.slug}`}
                            target="_blank"
                            aria-label={`Open /lp/${lp.slug}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-border hover:bg-muted"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected Page Form Editor + Live Preview */}
      {selectedId && detailQuery.isLoading && (
        <Skeleton className="h-96 w-full" />
      )}
      {selectedId && detailQuery.data && (
        <LandingPageEditor
          key={detailQuery.data.id}
          detail={detailQuery.data}
          projects={projects}
          campaigns={campaigns}
          publicSettings={settingsQuery.data}
          placeholderImages={placeholderImages}
        />
      )}

      {/* QR Code Modal */}
      {qrItem && (
        <QrCodeDialog
          open={Boolean(qrItem)}
          onOpenChange={(open) => !open && setQrItem(null)}
          slug={qrItem.slug}
          title={qrItem.title}
          campaignUtmKey={qrItem.campaignUtmKey}
        />
      )}

      {/* Create Landing Page Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Draft Landing Page</DialogTitle>
            <DialogDescription>
              Pages start unpublished until reviewed and explicitly published.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreatePage(e)} className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium">Page Title</label>
              <Input
                required
                placeholder="e.g. Royal Greens Phase 2 · Airport Plots"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">URL Slug</label>
                <Input
                  required
                  placeholder="royal-greens-phase2"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Template</label>
                <NativeSelect
                  value={newTemplate}
                  onChange={(e) =>
                    setNewTemplate(e.target.value as typeof newTemplate)
                  }
                >
                  <option value="plotted_layout">Plotted Layout</option>
                  <option value="farm_land">Farm Land</option>
                  <option value="nri_investor">NRI Investor</option>
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">Linked Project</label>
                <NativeSelect
                  value={newProjectId}
                  onChange={(e) => setNewProjectId(e.target.value)}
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
                  value={newCampaignId}
                  onChange={(e) => setNewCampaignId(e.target.value)}
                >
                  <option value="">None</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.utmKey}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create Draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Public WhatsApp & Consent Notice Settings Modal */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Public WhatsApp &amp; Consent Notice Settings</DialogTitle>
            <DialogDescription>
              Updates sticky WhatsApp CTA (blank hides CTA) and versioned notice
              hashed on every new consent record.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">
                  Public WhatsApp Number (blank hides button)
                </label>
                <Input
                  placeholder="+918040009000"
                  value={waNumber}
                  onChange={(e) => setWaNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Consent Notice Version</label>
                <Input
                  required
                  value={noticeVersion}
                  onChange={(e) => setNoticeVersion(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-medium">
                Required Enquiry Consent Checkbox Copy (enquiry_contact)
              </label>
              <Textarea
                rows={2}
                required
                value={enquiryNotice}
                onChange={(e) => setEnquiryNotice(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium">
                Optional WhatsApp Updates Checkbox Copy (marketing_updates)
              </label>
              <Textarea
                rows={2}
                required
                value={marketingNotice}
                onChange={(e) => setMarketingNotice(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSettingsOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateSettingsMutation.isPending}>
                {updateSettingsMutation.isPending ? "Saving..." : "Save Settings"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
