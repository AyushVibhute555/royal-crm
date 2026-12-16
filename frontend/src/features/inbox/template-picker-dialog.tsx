"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, FileText, Lock, Send } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { InboxDetailResponse, InboxTemplateItem } from "@/lib/api-client";
import { useInboxTemplatesQuery } from "./queries";
import { previewRenderedTemplate } from "./utils";

export function TemplatePickerDialog({
  open,
  onOpenChange,
  leadContext,
  contactName,
  isSending,
  onSendTemplate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadContext: InboxDetailResponse["leadContext"];
  contactName: string;
  isSending: boolean;
  onSendTemplate: (params: {
    template: InboxTemplateItem;
    variables: Record<string, string>;
    renderedPreview: string;
  }) => Promise<void>;
}) {
  const templatesQuery = useInboxTemplatesQuery();
  const [selectedId, setSelectedId] = useState<string>("");
  const [varOverrides, setVarOverrides] = useState<Record<string, string>>({});
  const [langFilter, setLangFilter] = useState<"" | "en" | "kn">("");

  const templates = useMemo(() => {
    const all = templatesQuery.data?.items ?? [];
    if (!langFilter) return all;
    return all.filter((t) => t.language === langFilter);
  }, [langFilter, templatesQuery.data?.items]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? templates[0] ?? null,
    [selectedId, templates],
  );

  const defaultVars = useMemo<Record<string, string>>(
    () => ({
      lead_name: leadContext?.fullName ?? contactName,
      project_name: leadContext?.projectName ?? "Royal Infra Projects",
    }),
    [contactName, leadContext?.fullName, leadContext?.projectName],
  );

  const mergedVars = useMemo(
    () => ({ ...defaultVars, ...varOverrides }),
    [defaultVars, varOverrides],
  );

  const consentBlockedReason = useMemo(() => {
    if (!selectedTemplate || !leadContext) return null;
    if (selectedTemplate.category === "marketing") {
      return !leadContext.marketingConsentAllowed
        ? leadContext.marketingConsentReason ??
            "Blocked: marketing opt-in required."
        : null;
    }
    return !leadContext.enquiryConsentAllowed
      ? leadContext.enquiryConsentReason ??
          "Blocked: enquiry consent required."
      : null;
  }, [leadContext, selectedTemplate]);

  const previewResult = useMemo(() => {
    if (!selectedTemplate) {
      return { preview: "", reraBlockedReason: null };
    }
    return previewRenderedTemplate({
      template: selectedTemplate,
      variables: mergedVars,
      projectReraStatus: leadContext?.projectReraStatus ?? null,
      projectReraNumber: leadContext?.projectReraNumber ?? null,
      projectReraDeclaration: leadContext?.projectReraDeclaration ?? null,
    });
  }, [
    leadContext?.projectReraDeclaration,
    leadContext?.projectReraNumber,
    leadContext?.projectReraStatus,
    mergedVars,
    selectedTemplate,
  ]);

  const blockedReason = consentBlockedReason ?? previewResult.reraBlockedReason;

  const handleConfirmSend = async () => {
    if (!selectedTemplate || blockedReason) return;
    await onSendTemplate({
      template: selectedTemplate,
      variables: mergedVars,
      renderedPreview: previewResult.preview,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-4 text-primary" />
            Choose Approved Message Template
          </DialogTitle>
          <DialogDescription>
            Required outside the 24-hour customer care window and before a customer&apos;s first inbound reply.
          </DialogDescription>
        </DialogHeader>

        {templatesQuery.isLoading ? (
          <Skeleton className="h-56 w-full" />
        ) : (
          <div className="grid gap-4 md:grid-cols-5">
            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLangFilter("")}
                  className={`rounded px-2 py-0.5 text-xs ${
                    langFilter === ""
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setLangFilter("en")}
                  className={`rounded px-2 py-0.5 text-xs ${
                    langFilter === "en"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLangFilter("kn")}
                  className={`rounded px-2 py-0.5 text-xs ${
                    langFilter === "kn"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  Kannada
                </button>
              </div>

              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {templates.map((tpl) => {
                  const isMktBlocked =
                    tpl.category === "marketing" &&
                    leadContext &&
                    !leadContext.marketingConsentAllowed;
                  const active = selectedTemplate?.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`template-option-${tpl.id}`}
                      onClick={() => setSelectedId(tpl.id)}
                      className={`w-full rounded-md border p-2 text-left text-xs transition-colors ${
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-medium text-foreground">
                          {tpl.name}
                        </span>
                        {isMktBlocked && (
                          <Lock className="mt-0.5 size-3 shrink-0 text-amber-600" />
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className="h-4 px-1 text-[9px] uppercase">
                          {tpl.language}
                        </Badge>
                        <Badge
                          variant={
                            tpl.category === "marketing" ? "secondary" : "outline"
                          }
                          className="h-4 px-1 text-[9px] capitalize"
                        >
                          {tpl.category}
                        </Badge>
                        {tpl.needsNativeReview && (
                          <Badge variant="outline" className="h-4 px-1 text-[9px]">
                            Needs native review
                          </Badge>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 md:col-span-3">
              {selectedTemplate ? (
                <>
                  {selectedTemplate.variables.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {selectedTemplate.variables.map((vName) => (
                        <div key={vName} className="space-y-1">
                          <Label
                            htmlFor={`tpl-var-${vName}`}
                            className="text-[11px]"
                          >
                            {vName}
                          </Label>
                          <Input
                            id={`tpl-var-${vName}`}
                            className="h-8 text-xs"
                            value={mergedVars[vName] ?? ""}
                            onChange={(e) =>
                              setVarOverrides((prev) => ({
                                ...prev,
                                [vName]: e.target.value,
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">
                      Rendered Message Preview (with RERA footer if registered)
                    </Label>
                    <div
                      className="whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground"
                      data-testid="template-rendered-preview"
                    >
                      {previewResult.preview}
                    </div>
                  </div>

                  {blockedReason && (
                    <div
                      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
                      role="alert"
                      data-testid="template-blocked-reason"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      <span>{blockedReason}</span>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No templates available.
                </p>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              !selectedTemplate ||
              Boolean(blockedReason) ||
              isSending
            }
            onClick={() => void handleConfirmSend()}
            data-testid="confirm-send-template-btn"
          >
            <Send className="mr-1.5 size-3.5" />
            {isSending ? "Sending..." : "Send Template (Simulated)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
