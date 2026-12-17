"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createBrowserApiClient } from "@/lib/api-client";

type JsonRecord = Record<string, unknown>;

export function SettingsWorkspace({ role }: { role: "owner_admin" | "manager" }) {
  const api = useMemo(() => createBrowserApiClient(), []);
  const [data, setData] = useState<JsonRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [assignmentText, setAssignmentText] = useState("");
  const [brandingText, setBrandingText] = useState("");
  const [slaMinutes, setSlaMinutes] = useState("15");
  const [strategy, setStrategy] = useState("round_robin");
  const [whatsappText, setWhatsappText] = useState("");
  const [consentText, setConsentText] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void api.GET("/api/settings").then(({ data: next, response }) => {
        if (response.ok && next) setData(next as JsonRecord);
        else setError("Settings could not be loaded.");
        setLoading(false);
      }).catch(() => {
        setError("Settings could not be loaded.");
        setLoading(false);
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [api]);

  async function saveAssignment() {
    if (!data) return;
    const parsed = assignmentText.trim();
    if (!parsed) return;
    const result = await api.PATCH("/api/settings/assignment-sla", {
      body: {
        sectionVersion: String(data.sectionVersion),
        reason: assignmentText.trim(),
        strategy: strategy as "round_robin" | "by_project" | "by_language" | "least_loaded" | "by_project_and_language",
        slaMinutes: Number(slaMinutes),
        workingHours: { start: "09:30", end: "19:00", days: [1, 2, 3, 4, 5, 6] },
      },
    });
    if (!result.response.ok) setError("Assignment and SLA change failed.");
    else setDirty(false);
  }

  async function saveBranding() {
    if (!data) return;
    if (!brandingText.trim() && !whatsappText.trim() && !consentText.trim()) return;
    const result = await api.PATCH("/api/settings/public-branding", {
      body: {
        sectionVersion: String(data.sectionVersion),
        reason: "Updated public capture or branding",
        ...(brandingText.trim() ? { companyName: brandingText.trim() } : {}),
        ...(whatsappText.trim() ? { publicWhatsappNumber: whatsappText.trim() } : {}),
        ...(consentText.trim() ? { consentNoticeText: consentText.trim() } : {}),
      },
    });
    if (!result.response.ok) setError("Branding change failed.");
    else setDirty(false);
  }

  async function changeTeamRole(member: JsonRecord, roleValue: string) {
    if (!data) return;
    const reason = window.prompt("Reason for role or active-state change");
    if (!reason) return;
    const confirmation = roleValue === "owner_admin"
      ? window.prompt('Type PROMOTE OWNER to confirm promotion')
      : undefined;
    const result = await api.PATCH("/api/settings/team-roles/{userId}", {
      params: { path: { userId: String(member.id) } },
      body: {
        sectionVersion: String(data.sectionVersion),
        reason,
        ...(confirmation ? { confirmation } : {}),
        role: roleValue as "owner_admin" | "manager" | "agent" | "marketing",
      },
    });
    if (!result.response.ok) setError("Team role change failed.");
    else {
      setDirty(false);
      window.location.reload();
    }
  }

  async function deactivateMember(member: JsonRecord) {
    if (!data) return;
    const reason = window.prompt("Reason for deactivation");
    if (!reason) return;
    const result = await api.PATCH("/api/settings/team-roles/{userId}", {
      params: { path: { userId: String(member.id) } },
      body: {
        sectionVersion: String(data.sectionVersion),
        reason,
        isActive: false,
      },
    });
    if (!result.response.ok) setError("Deactivation failed.");
    else window.location.reload();
  }

  async function createTemplate() {
    if (!data) return;
    const name = window.prompt("Template name");
    const body = window.prompt("Plain-text template body");
    if (!name || !body) return;
    const reason = window.prompt("Reason for template creation");
    if (!reason) return;
    const result = await api.POST("/api/settings/templates", {
      body: {
        sectionVersion: String(data.sectionVersion),
        reason,
        name,
        category: "utility",
        language: "en",
        body,
        variables: [],
        isReraRequired: false,
        needsNativeReview: false,
      },
    });
    if (!result.response.ok) setError("Template creation failed.");
    else window.location.reload();
  }

  async function editTemplate(template: JsonRecord) {
    if (!data) return;
    const name = window.prompt("Template name", String(template.name));
    const body = window.prompt("Plain-text template body", String(template.body));
    if (!name || !body) return;
    const reason = window.prompt("Reason for template edit");
    if (!reason) return;
    const result = await api.PATCH("/api/settings/templates/{templateId}", {
      params: { path: { templateId: String(template.id) } },
      body: {
        sectionVersion: String(data.sectionVersion),
        reason,
        name,
        body,
      },
    });
    if (!result.response.ok) setError("Template edit failed.");
    else window.location.reload();
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading settings…</p>;
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">No settings available.</p>;

  const team = data.teamRoles as JsonRecord;
  const templates = data.templates as JsonRecord[];
  const pipeline = data.pipeline as JsonRecord;
  const inventory = data.inventoryBooking as JsonRecord;
  const publicBranding = data.publicBranding as JsonRecord;

  return (
    <div className="space-y-4">
      {dirty && (
        <div className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm">
          Unsaved changes. Review before leaving this page.
        </div>
      )}
      <Tabs defaultValue="team">
        <TabsList>
          <TabsTrigger value="team">Team and roles</TabsTrigger>
          <TabsTrigger value="templates">Message templates</TabsTrigger>
          <TabsTrigger value="assignment">Assignment and SLA</TabsTrigger>
          <TabsTrigger value="branding">Public capture and branding</TabsTrigger>
          <TabsTrigger value="pipeline">Pipeline (read-only)</TabsTrigger>
          <TabsTrigger value="inventory">Inventory and units (read-only)</TabsTrigger>
        </TabsList>

        <TabsContent value="team">
          <Card>
            <CardHeader><CardTitle>Team and roles</CardTitle><CardDescription>{role === "owner_admin" ? "Owner may edit roles and active state." : "Manager can view users only."}</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {((team.users as JsonRecord[]) ?? []).map((member) => (
                <div key={String(member.id)} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                  <div><p className="font-medium">{String(member.name)}</p><p className="text-xs text-muted-foreground">{String(member.email)}</p></div>
                  <div className="flex items-center gap-2">
                    {role === "owner_admin" ? (
                      <>
                        <select
                          className="rounded-md border border-border bg-background px-2 py-1 text-sm"
                          defaultValue={String(member.role)}
                          aria-label={`Role for ${String(member.name)}`}
                          onChange={(event) => void changeTeamRole(member, event.target.value)}
                        >
                          <option value="owner_admin">Owner</option>
                          <option value="manager">Manager</option>
                          <option value="agent">Agent</option>
                          <option value="marketing">Marketing</option>
                        </select>
                        <Button size="sm" variant="outline" disabled={!member.isActive} onClick={() => void deactivateMember(member)}>Deactivate</Button>
                      </>
                    ) : <Badge variant="outline">{String(member.role)}</Badge>}
                    <Badge variant={member.isActive ? "success" : "secondary"}>{member.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                </div>
              ))}
              {role !== "owner_admin" && <p className="text-xs text-muted-foreground">Team editing is restricted to the Owner.</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Message templates</CardTitle><CardDescription>EN/KN/HI templates; Kannada items show native-speaker review status.</CardDescription></div><Button size="sm" onClick={() => void createTemplate()}>Create template</Button></CardHeader>
            <CardContent className="space-y-2">
              {templates.map((template) => (
                <div key={String(template.id)} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><p className="font-medium">{String(template.name)}</p><div className="flex items-center gap-2"><Badge variant="outline">v{String(template.version)}</Badge><Button size="sm" variant="outline" onClick={() => void editTemplate(template)}>Edit</Button></div></div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{String(template.body)}</p>
                  {template.language === "kn" && <Badge variant="accent" className="mt-2">Needs native-speaker review</Badge>}
                </div>
              ))}
              {templates.length === 0 && <p className="text-sm text-muted-foreground">No templates configured.</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assignment">
          <Card>
            <CardHeader><CardTitle>Assignment and SLA</CardTitle><CardDescription>Asia/Kolkata working hours and next-lead assignment preview.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <pre className="rounded-lg border border-border p-3 text-xs">{JSON.stringify(data.assignmentSla, null, 2)}</pre>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm"
                  aria-label="Assignment strategy"
                  value={strategy}
                  onChange={(event) => { setStrategy(event.target.value); setDirty(true); }}
                >
                  <option value="round_robin">Round robin</option>
                  <option value="by_project">By project</option>
                  <option value="by_language">By language</option>
                  <option value="least_loaded">Least loaded</option>
                  <option value="by_project_and_language">Project and language</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  className="rounded-md border border-border bg-background px-3 py-2 text-sm"
                  aria-label="SLA minutes"
                  value={slaMinutes}
                  onChange={(event) => { setSlaMinutes(event.target.value); setDirty(true); }}
                />
              </div>
              <input
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                aria-label="Assignment change note"
                value={assignmentText}
                onChange={(event) => { setAssignmentText(event.target.value); setDirty(true); }}
                placeholder="Reason or change note"
              />
              <Button size="sm" onClick={saveAssignment} disabled={!assignmentText.trim()}>Save assignment settings</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="branding">
          <Card>
            <CardHeader><CardTitle>Public capture and branding</CardTitle><CardDescription>Company display name, fixed palette, WhatsApp number and consent notice.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <pre className="rounded-lg border border-border p-3 text-xs">{JSON.stringify(publicBranding, null, 2)}</pre>
              <input
                type="tel"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                aria-label="Public WhatsApp number"
                value={whatsappText}
                onChange={(event) => { setWhatsappText(event.target.value); setDirty(true); }}
                placeholder="E.164 number, for example +918040009000"
              />
              <textarea
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                aria-label="Consent notice text"
                value={consentText}
                onChange={(event) => { setConsentText(event.target.value); setDirty(true); }}
                placeholder="Consent notice text"
                maxLength={4000}
              />
              <input
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                aria-label="Company display name"
                value={brandingText}
                onChange={(event) => { setBrandingText(event.target.value); setDirty(true); }}
                placeholder={String(publicBranding.companyName ?? "")}
              />
              <Button size="sm" onClick={saveBranding} disabled={!brandingText.trim()}>Save company name</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pipeline">
          <Card>
            <CardHeader><CardTitle>Pipeline sources and lost reasons</CardTitle><CardDescription>Read-only in M9b.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <div><p className="mb-2 text-xs font-medium text-muted-foreground">Stages</p><div className="flex flex-wrap gap-2">{((pipeline.stages as string[]) ?? []).map((stage) => <Badge key={stage} variant="outline">{stage}</Badge>)}</div></div>
              <div><p className="mb-2 text-xs font-medium text-muted-foreground">Sources</p><div className="flex flex-wrap gap-2">{((pipeline.sources as string[]) ?? []).map((source) => <Badge key={source} variant="secondary">{source}</Badge>)}</div></div>
              <div><p className="mb-2 text-xs font-medium text-muted-foreground">Lost reasons</p><div className="flex flex-wrap gap-2">{((pipeline.lostReasons as string[]) ?? []).map((reason) => <Badge key={reason} variant="secondary">{reason}</Badge>)}</div></div>
              <p className="text-xs text-muted-foreground">Editing is unavailable in M9b.</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="inventory">
          <Card>
            <CardHeader><CardTitle>Inventory, booking and units</CardTitle><CardDescription>Read-only in M9b.</CardDescription></CardHeader>
            <CardContent><pre className="rounded-lg border border-border p-3 text-xs">{JSON.stringify(inventory, null, 2)}</pre><p className="mt-2 text-xs text-muted-foreground">Editing is unavailable in M9b.</p></CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
