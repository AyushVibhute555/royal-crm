"use client";

import { Download, ExternalLink, FileBadge2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

interface ProjectSampleDocsCardProps {
  projectId: string;
}

const SAMPLE_DOCS = [
  {
    kind: "brochure" as const,
    title: "Project Brochure",
    subtitle: "Master features, highlights, and RERA declaration",
  },
  {
    kind: "layout-sheet" as const,
    title: "Layout Plan Sheet",
    subtitle: "Unit mix, dimensions, and availability snapshot",
  },
  {
    kind: "approvals-checklist" as const,
    title: "Approvals Checklist",
    subtitle: "Company-declared statutory & dossier readiness items",
  },
];

export function ProjectSampleDocsCard({
  projectId,
}: ProjectSampleDocsCardProps) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileBadge2 className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">
            Sample Project Documents
          </h3>
          <Badge variant="outline">SAMPLE</Badge>
        </div>
        <span className="text-xs text-muted-foreground">
          Generated dynamically from project inventory as PDF
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SAMPLE_DOCS.map((doc) => (
          <div
            key={doc.kind}
            className="flex flex-col justify-between gap-2 rounded-md border border-border bg-muted/20 p-3"
          >
            <div>
              <div className="text-sm font-medium text-foreground">
                {doc.title}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {doc.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <a
                href={`/api/documents/projects/${projectId}/${doc.kind}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open PDF
              </a>
              <a
                href={`/api/documents/projects/${projectId}/${doc.kind}?download=1`}
                className="inline-flex h-8 items-center gap-1 rounded border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
