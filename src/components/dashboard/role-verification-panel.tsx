"use client";

import { useEffect, useState } from "react";
import { Lock, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { UserRole } from "@/server/authz/permissions";
import type { SerializedLead } from "@/server/authz/serialize";

interface AuditEntry {
  id: string;
  action: string;
  actorRole: string | null;
  actorName: string | null;
  targetType: string | null;
  reason: string | null;
  createdAt: string;
}

export function RoleVerificationPanel({ role }: { role: UserRole }) {
  const canViewLeads = role !== "marketing";
  const canViewAudits = role === "owner_admin" || role === "manager";

  const [leads, setLeads] = useState<SerializedLead[] | null>(
    canViewLeads ? null : [],
  );
  const [leadScope, setLeadScope] = useState<string | null>(null);
  const [leadsDenied, setLeadsDenied] = useState(!canViewLeads);

  const [audits, setAudits] = useState<AuditEntry[] | null>(
    canViewAudits ? null : [],
  );
  const [auditsDenied, setAuditsDenied] = useState(!canViewAudits);

  useEffect(() => {
    let active = true;

    async function load() {
      if (canViewLeads) {
        const leadsRes = await fetch("/api/leads?limit=5");
        if (!active) return;
        if (leadsRes.status === 403) {
          setLeadsDenied(true);
          setLeads([]);
        } else if (leadsRes.ok) {
          const data = (await leadsRes.json()) as {
            scope: string;
            items: SerializedLead[];
          };
          setLeadScope(data.scope);
          setLeads(data.items);
        } else {
          setLeads([]);
        }
      }

      if (canViewAudits) {
        const auditRes = await fetch("/api/audit-logs?limit=5");
        if (!active) return;
        if (auditRes.status === 403) {
          setAuditsDenied(true);
          setAudits([]);
        } else if (auditRes.ok) {
          const data = (await auditRes.json()) as { items: AuditEntry[] };
          setAudits(data.items);
        } else {
          setAudits([]);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [canViewLeads, canViewAudits]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Scoped Leads Preview (API Serialiser)</CardTitle>
              <CardDescription className="mt-1">
                Fetched from <code className="font-mono">/api/leads</code> with
                server-side masking &amp; ownership scoping.
              </CardDescription>
            </div>
            <Users className="h-5 w-5 text-accent" />
          </div>
        </CardHeader>
        <CardContent>
          {leads === null ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : leadsDenied ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-accent" />
              <span>
                <code className="font-mono">/api/leads</code> returned{" "}
                <strong>403 Forbidden</strong>. Marketing role accesses
                aggregates only.
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span>Scope:</span>
                <Badge variant="outline">{leadScope ?? "all"}</Badge>
                {role === "agent" && (
                  <Badge variant="accent">PII masked in API JSON</Badge>
                )}
              </div>
              {leads.map((lead) => (
                <div
                  key={lead.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {lead.fullName ?? "Hidden"}
                    </p>
                    <p className="text-muted-foreground">
                      {lead.locality ?? "Bengaluru"} · {lead.stage}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-mono text-foreground">
                      {lead.contact.phone ?? lead.contact.maskedPhone ?? "No phone"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {lead.contact.email ?? lead.contact.maskedEmail ?? "—"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Audit Events (Append-Only)</CardTitle>
              <CardDescription className="mt-1">
                Fetched from <code className="font-mono">/api/audit-logs</code>{" "}
                (protected by PostgreSQL trigger).
              </CardDescription>
            </div>
            <ShieldCheck className="h-5 w-5 text-accent" />
          </div>
        </CardHeader>
        <CardContent>
          {audits === null ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : auditsDenied ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-accent" />
              <span>
                <code className="font-mono">/api/audit-logs</code> returned{" "}
                <strong>403 Forbidden</strong> for role <strong>{role}</strong>.
              </span>
            </div>
          ) : audits.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No audit log entries recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {audits.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      {entry.action}
                      {entry.actorName ? ` · ${entry.actorName}` : ""}
                    </p>
                    <p className="truncate text-muted-foreground">
                      {entry.reason ?? `${entry.targetType ?? "event"} recorded`}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    {entry.actorRole ?? "system"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
