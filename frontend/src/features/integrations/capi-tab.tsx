"use client";

import { useState } from "react";
import { AlertCircle, Eye, FlaskConical, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { CapiEventItem } from "@/lib/api-client";
import { formatDateTimeIN } from "@/lib/format";
import {
  useCapiOverviewQuery,
  useUpdateCapiMappingMutation,
} from "./queries";

const CAPI_STAGE_FIELDS: Array<{
  stage: "qualified" | "visited" | "booked";
  label: string;
  placeholder: string;
}> = [
  {
    stage: "qualified",
    label: "Qualified Stage",
    placeholder: "Lead_Qualified",
  },
  {
    stage: "visited",
    label: "Visited Stage",
    placeholder: "SiteVisitCompleted",
  },
  {
    stage: "booked",
    label: "Booked Stage",
    placeholder: "Purchase",
  },
];

export function CapiTab({ userRole }: { userRole: string }) {
  const query = useCapiOverviewQuery();
  const updateMappingMutation = useUpdateCapiMappingMutation();

  const [mappingOverrides, setMappingOverrides] = useState<
    Record<string, string>
  >({});
  const [inspectedRow, setInspectedRow] = useState<CapiEventItem | null>(null);

  const canEditMapping = userRole === "owner_admin" || userRole === "manager";

  const getFieldValue = (stage: "qualified" | "visited" | "booked", fallback: string) =>
    mappingOverrides[stage] ?? query.data?.stageMapping?.[stage] ?? fallback;

  const handleSaveMapping = async () => {
    const clean: Record<string, string> = {};
    for (const f of CAPI_STAGE_FIELDS) {
      const val = getFieldValue(f.stage, f.placeholder).trim();
      if (!val) {
        toast.error(`${f.label} event name cannot be empty`);
        return;
      }
      clean[f.stage] = val;
    }
    try {
      await updateMappingMutation.mutateAsync(clean);
      setMappingOverrides({});
      toast.success("Conversions API stage mapping updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save mapping");
    }
  };

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-destructive">
          <AlertCircle className="size-4" />
          <span>{query.error.message}</span>
        </CardContent>
      </Card>
    );
  }

  const data = query.data!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-4 shrink-0" />
          <span>
            <strong>Simulated Conversions API:</strong> Stage updates for Meta leads write hashed{" "}
            <code>user_data</code> rows to <code>capi_events</code> only. Zero network calls are dispatched to Meta.
          </span>
        </div>
        <Badge
          variant="secondary"
          className="border border-amber-400 bg-amber-100 text-amber-950"
        >
          {data.mode === "simulated" ? "Simulated" : data.mode}
        </Badge>
      </div>

      {/* Stage-to-event mapping card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                CRM Stage to Meta CAPI Event Mapping
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Fires once per (lead, event name) only when the lead carries a{" "}
                <code>meta_lead_id</code>.
              </p>
            </div>
            {canEditMapping && (
              <Button
                type="button"
                size="sm"
                disabled={updateMappingMutation.isPending}
                onClick={handleSaveMapping}
              >
                <Save className="mr-1.5 size-3.5" />
                {updateMappingMutation.isPending ? "Saving..." : "Save Mapping"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {CAPI_STAGE_FIELDS.map((field) => (
            <div key={field.stage} className="space-y-1.5">
              <Label htmlFor={`capi-map-${field.stage}`} className="text-xs">
                {field.label}
              </Label>
              <Input
                id={`capi-map-${field.stage}`}
                className="h-8 font-mono text-xs"
                value={getFieldValue(field.stage, field.placeholder)}
                disabled={!canEditMapping}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setMappingOverrides((prev) => ({
                    ...prev,
                    [field.stage]: e.target.value,
                  }))
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Hashed CAPI events log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Simulated CAPI Event Log (Hashed Customer Info Only)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {data.items.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No simulated CAPI events recorded yet. Move a Meta-captured lead to Qualified, Visited, or Booked.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Event Name</th>
                    <th className="px-4 py-2.5 font-medium">CRM Stage</th>
                    <th className="px-4 py-2.5 font-medium">Event ID</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Recorded (IST)</th>
                    <th className="px-4 py-2.5 text-right font-medium">Payload</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((row) => (
                    <tr key={row.id} data-testid={`capi-row-${row.eventName}`}>
                      <td className="px-4 py-2.5 font-mono font-medium">
                        {row.eventName}
                      </td>
                      <td className="px-4 py-2.5 capitalize">{row.stage}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {row.eventId ?? "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant="secondary"
                          className="border border-amber-300 bg-amber-100 text-amber-900"
                        >
                          {row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {formatDateTimeIN(row.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setInspectedRow(row)}
                        >
                          <Eye className="mr-1 size-3.5" />
                          Hashed Payload
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(inspectedRow)}
        onOpenChange={(open) => {
          if (!open) setInspectedRow(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Simulated CAPI Hashed Payload</DialogTitle>
            <DialogDescription>
              Customer identifiers (em, ph, fn, ln, ct) are normalized per Meta rules and SHA-256 hashed before storage. Zero raw phone or email values are stored.
            </DialogDescription>
          </DialogHeader>
          {inspectedRow && (
            <pre
              className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-3 font-mono text-[11px]"
              data-testid="capi-hashed-payload-json"
            >
              {JSON.stringify(inspectedRow.payload, null, 2)}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
