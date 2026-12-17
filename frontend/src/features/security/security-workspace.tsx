"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createBrowserApiClient } from "@/lib/api-client";

type JsonRecord = Record<string, unknown>;

export function SecurityWorkspace({ role }: { role: "owner_admin" | "manager" }) {
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState<JsonRecord | null>(null);
  const [sessions, setSessions] = useState<JsonRecord[]>([]);
  const [consents, setConsents] = useState<JsonRecord[]>([]);
  const [audits, setAudits] = useState<JsonRecord[]>([]);
  const [alerts, setAlerts] = useState<JsonRecord[]>([]);
  const [dataRequests, setDataRequests] = useState<JsonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const api = useMemo(() => createBrowserApiClient(), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, consentsRes, auditsRes, alertsRes, requestsRes] = await Promise.all([
        api.GET("/api/security/overview"),
        api.GET("/api/security/consent-ledger"),
        api.GET("/api/audit-logs", { params: { query: { limit: 20, page: 1 } } }),
        api.GET("/api/security/alerts"),
        api.GET("/api/security/data-requests"),
      ]);
      if (overviewRes.data) setOverview(overviewRes.data as JsonRecord);
      if (consentsRes.data) setConsents((consentsRes.data as { items: JsonRecord[] }).items);
      if (auditsRes.data) setAudits((auditsRes.data as { items: JsonRecord[] }).items);
      if (alertsRes.data) setAlerts((alertsRes.data as { items: JsonRecord[] }).items);
      if (requestsRes.data) setDataRequests((requestsRes.data as { items: JsonRecord[] }).items);
      if (role === "owner_admin") {
        const sessionsRes = await api.GET("/api/security/sessions");
        if (sessionsRes.data) setSessions((sessionsRes.data as { items: JsonRecord[] }).items);
      }
    } catch {
      setError("Security data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [role, api]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function revokeSession(id: string) {
    const reason = window.prompt("Reason for session revoke");
    if (!reason) return;
    await api.POST("/api/security/sessions/{sessionId}/revoke", {
      params: { path: { sessionId: id } },
      body: { reason },
    });
    await load();
  }

  async function revokeConsent(id: string) {
    const reason = window.prompt("Reason for consent revoke");
    if (!reason) return;
    await api.PATCH("/api/security/consent-ledger/{id}", {
      params: { path: { id } },
      body: { status: "revoked", reason },
    });
    await load();
  }

  async function exportAudit() {
    const reason = window.prompt("Reason for audit export");
    if (!reason) return;
    await api.POST("/api/audit-logs/export", { body: { reason } });
  }

  async function offboardAgent() {
    const agentUserId = window.prompt("Agent user ID");
    if (!agentUserId) return;
    const replacementUserId = window.prompt("Replacement active user ID (leave blank for unassigned)") || null;
    const reason = window.prompt("Reason for offboarding");
    if (!reason) return;
    await api.POST("/api/security/offboard-agent", {
      body: { agentUserId, replacementUserId, deactivate: true, reason },
    });
    await load();
  }

  const tabs = ["overview", "audit", "sessions", "consent", "requests", "alerts"];
  const policy = overview?.policy as JsonRecord | undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          (item !== "sessions" || role === "owner_admin") && (
            <Button key={item} size="sm" variant={tab === item ? "default" : "outline"} onClick={() => setTab(item)}>
              {item[0]!.toUpperCase() + item.slice(1)}
            </Button>
          )
        ))}
      </div>

      {loading && <p className="text-sm text-muted-foreground">Loading security data…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Security policy</CardTitle><CardDescription>Effective Owner-controlled policy</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {policy && Object.entries(policy).map(([key, value]) => (
                <div key={key} className="flex justify-between border-b border-border py-2 text-sm"><span className="text-muted-foreground">{key}</span><Badge variant="outline">{String(value)}</Badge></div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Backup status</CardTitle><CardDescription>Demo environment only</CardDescription></CardHeader>
            <CardContent><Badge variant="accent">Demo</Badge><p className="mt-3 text-sm text-muted-foreground">Production design commitment; not a certification.</p></CardContent>
          </Card>
        </div>
      )}

      {tab === "audit" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div><CardTitle>Append-only audit log</CardTitle><CardDescription>Server-side pagination and filtering</CardDescription></div>
            {role === "owner_admin" && <Button size="sm" variant="outline" onClick={exportAudit}>Export CSV</Button>}
          </CardHeader>
          <CardContent className="space-y-2">
            {audits.map((row) => (
              <div key={String(row.id)} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex justify-between"><strong>{String(row.action)}</strong><span className="text-xs text-muted-foreground">{String(row.createdAt)}</span></div>
                <p className="mt-1 text-xs text-muted-foreground">{String(row.reason ?? "No reason")}</p>
              </div>
            ))}
            {audits.length === 0 && <p className="text-sm text-muted-foreground">No audit events.</p>}
          </CardContent>
        </Card>
      )}

      {tab === "sessions" && role === "owner_admin" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div><CardTitle>Active sessions</CardTitle><CardDescription>IP and user agent only; tokens are never displayed</CardDescription></div>
            <Button size="sm" variant="destructive" onClick={offboardAgent}>Offboard agent</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((row) => (
              <div key={String(row.id)} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <div><p className="font-medium">{String(row.userName)} · {String(row.role)}</p><p className="text-xs text-muted-foreground">{String(row.ipAddress ?? "Unknown IP")} · {String(row.userAgent ?? "Unknown device")}</p></div>
                <Button size="sm" variant="outline" onClick={() => revokeSession(String(row.id))}>Revoke</Button>
              </div>
            ))}
            {sessions.length === 0 && <p className="text-sm text-muted-foreground">No active sessions.</p>}
          </CardContent>
        </Card>
      )}

      {tab === "consent" && (
        <Card>
          <CardHeader><CardTitle>Consent ledger</CardTitle><CardDescription>Records may be revoked, never changed back to granted</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {consents.map((row) => (
              <div key={String(row.id)} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                <div><p className="font-medium">{String(row.purpose)} · {String(row.channel)}</p><p className="text-xs text-muted-foreground">{String(row.source)} · {String(row.noticeVersion)}</p></div>
                <div className="flex items-center gap-2"><Badge variant={row.status === "granted" ? "success" : "secondary"}>{String(row.status)}</Badge>{role === "owner_admin" && row.status !== "revoked" && <Button size="sm" variant="outline" onClick={() => revokeConsent(String(row.id))}>Revoke</Button>}</div>
              </div>
            ))}
            {consents.length === 0 && <p className="text-sm text-muted-foreground">No consent records.</p>}
          </CardContent>
        </Card>
      )}

      {tab === "requests" && (
        <Card>
          <CardHeader><CardTitle>Deletion and access requests</CardTitle><CardDescription>Approval and execution are Owner-only</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {dataRequests.map((row) => (
              <div key={String(row.id)} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex justify-between"><span>{String(row.requestType)} · {String(row.subjectReference)}</span><Badge variant="outline">{String(row.status)}</Badge></div>
                <p className="mt-1 text-xs text-muted-foreground">Due {String(row.dueAt)}</p>
              </div>
            ))}
            {dataRequests.length === 0 && <p className="text-sm text-muted-foreground">No data requests.</p>}
          </CardContent>
        </Card>
      )}

      {tab === "alerts" && (
        <Card>
          <CardHeader><CardTitle>Security alerts</CardTitle><CardDescription>Rule-based operational signals</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {alerts.map((row) => (
              <div key={String(row.id)} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                <div><Badge variant={row.severity === "high" ? "destructive" : "accent"}>{String(row.severity)}</Badge><p className="mt-1">{String(row.message)}</p></div>
              </div>
            ))}
            {alerts.length === 0 && <p className="text-sm text-muted-foreground">No active security alerts.</p>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
