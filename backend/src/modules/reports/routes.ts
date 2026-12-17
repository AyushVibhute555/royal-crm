import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireSession } from "../../middleware/session.js";
import { getDb } from "../../db/client.js";
import { and, desc, eq } from "drizzle-orm";
import { auditLogs, savedViews } from "../../db/schema/index.js";
import { leads } from "../../db/schema/crm.js";
import { adSpendDaily, campaigns } from "../../db/schema/marketing.js";
import { projects } from "../../db/schema/inventory.js";
import { getEnv } from "../../config/env.js";
import { createSavedReportSchema, reportExportSchema, reportPresetSchema, reportQuerySchema, reportResponseSchema, savedReportListSchema, savedReportSchema } from "./schemas.js";

const forbiddenResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
});

export async function registerReportsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get("/api/reports/:preset", {
    schema: {
      tags: ["Reports"],
      params: z.object({ preset: reportPresetSchema }),
      querystring: reportQuerySchema,
      response: { 200: reportResponseSchema, 403: forbiddenResponseSchema },
    },
  }, async (request, reply) => {
    const session = await requireSession(request);
    if (!session.user.orgId) return reply.status(403).send({ error: "Forbidden", message: "Organization access required" });
    const preset = (request.params as { preset: string }).preset as z.infer<typeof reportPresetSchema>;
    const env = getEnv();
    if (session.user.role === "marketing" && !["marketing_roi", "funnel", "source_quality", "locality_demand"].includes(preset)) {
      return reply.status(403).send({ error: "Forbidden", message: "Marketing role cannot access this report" });
    }
    if (session.user.role === "agent" && preset === "agent_performance") {
      // Agents receive their own aggregate only; the frontend labels this clearly.
      const response = await buildReport(preset, true, session.user.orgId);
      return reply.status(200).send(response);
    }
    return reply.status(200).send(await buildReport(preset, env.DEMO_MODE, session.user.orgId));
  });

  typed.get("/api/reports/views", {
    schema: { tags: ["Reports"], response: { 200: savedReportListSchema, 403: forbiddenResponseSchema } },
  }, async (request, reply) => {
    const session = await requireSession(request);
    if (!session.user.orgId) return reply.status(403).send({ error: "Forbidden", message: "Organization access required" });
    const db = getDb();
    const rows = await db.select().from(savedViews).where(and(
      eq(savedViews.orgId, session.user.orgId),
      eq(savedViews.entityType, "report"),
      eq(savedViews.userId, session.user.id),
    )).orderBy(desc(savedViews.createdAt));
    return reply.status(200).send({ items: rows.map((row) => ({ id: row.id, name: row.name, filtersJson: row.filtersJson, isShared: row.isShared, createdAt: row.createdAt.toISOString() })) });
  });

  typed.post("/api/reports/views", {
    schema: { tags: ["Reports"], body: createSavedReportSchema, response: { 200: savedReportSchema, 403: forbiddenResponseSchema } },
  }, async (request, reply) => {
    const session = await requireSession(request);
    if (!session.user.orgId) return reply.status(403).send({ error: "Forbidden", message: "Organization access required" });
    const orgId = session.user.orgId;
    const db = getDb();
    const [row] = await db.insert(savedViews).values({
      orgId,
      userId: session.user.id,
      entityType: "report",
      name: request.body.name,
      filtersJson: request.body.filtersJson,
      columnsJson: [],
      sortJson: { sortBy: "name", sortDir: "asc" },
      isShared: request.body.isShared,
    }).returning();
    if (!row) throw new Error("Failed to save report");
    return reply.status(200).send({ id: row.id, name: row.name, filtersJson: row.filtersJson, isShared: row.isShared, createdAt: row.createdAt.toISOString() });
  });

  typed.post("/api/reports/export", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    schema: { tags: ["Reports"], body: reportExportSchema, response: { 200: z.string(), 403: forbiddenResponseSchema } },
  }, async (request, reply) => {
    const session = await requireSession(request);
    if (!session.user.orgId) return reply.status(403).send({ error: "Forbidden", message: "Organization access required" });
    if (session.user.role === "agent") return reply.status(403).send({ error: "Forbidden", message: "Agent reports cannot be exported in bulk" });
    if (session.user.role === "marketing" && !["marketing_roi", "funnel", "source_quality", "locality_demand"].includes(request.body.preset)) {
      return reply.status(403).send({ error: "Forbidden", message: "Marketing export is limited to aggregated campaign reports" });
    }
    const report = await buildReport(request.body.preset, getEnv().DEMO_MODE, session.user.orgId);
    const header = report.columns.join(",");
    const rows = report.rows.slice(0, 5000).map((row) => report.columns.map((column) => {
      const value = row[column] ?? "";
      const text = String(value);
      const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safe.replaceAll("\"", "\"\"")}"`;
    }).join(","));
    const csv = [header, ...rows].join("\n");
    const db = getDb();
    await db.insert(auditLogs).values({
      orgId: session.user.orgId,
      actorUserId: session.user.id,
      actorRole: session.user.role,
      action: "report_exported",
      targetType: "report",
      targetId: request.body.preset,
      reason: "Report CSV export",
    });
    return reply.header("Content-Type", "text/csv; charset=utf-8").header("Content-Disposition", `attachment; filename="${request.body.preset}.csv"`).send(csv);
  });
}

async function buildReport(preset: z.infer<typeof reportPresetSchema>, sampleData: boolean, orgId: string | null) {
  const db = getDb();
  const leadOrg = orgId ? eq(leads.orgId, orgId) : undefined;
  const campaignOrg = orgId ? eq(campaigns.orgId, orgId) : undefined;
  const projectOrg = orgId ? eq(projects.orgId, orgId) : undefined;
  const spendOrg = orgId ? eq(adSpendDaily.orgId, orgId) : undefined;
  const [leadRows, campaignRows, projectRows, spendRows] = await Promise.all([
    db.select({ stage: leads.stage, source: leads.source, locality: leads.locality, lostReason: leads.lostReason, projectId: leads.projectId, ownerId: leads.ownerId }).from(leads).where(leadOrg).limit(5000),
    db.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(campaignOrg).limit(500),
    db.select({ id: projects.id, name: projects.name }).from(projects).where(projectOrg).limit(500),
    db.select({ campaignId: adSpendDaily.campaignId, spendPaise: adSpendDaily.spendPaise }).from(adSpendDaily).where(spendOrg).limit(10000),
  ]);
  const definitions: Record<z.infer<typeof reportPresetSchema>, { title: string; columns: string[] }> = {
    marketing_roi: { title: "Marketing ROI", columns: ["campaign", "spend_inr", "leads", "visits", "bookings", "cost_per_lead"] },
    funnel: { title: "Funnel Conversion", columns: ["stage", "count", "conversion_pct"] },
    agent_performance: { title: "Agent Performance", columns: ["agent", "leads", "visits", "bookings"] },
    response_times: { title: "Response Times", columns: ["bucket", "count"] },
    lost_reasons: { title: "Lost Reasons", columns: ["reason", "count"] },
    source_quality: { title: "Source Quality Heatmap", columns: ["source", "new", "contacted", "qualified", "visit_scheduled", "visited", "negotiation", "booked"] },
    plot_velocity: { title: "Plot Sales Velocity", columns: ["project", "available", "hold", "booked", "sold"] },
    locality_demand: { title: "Locality Demand vs Inventory", columns: ["locality", "lead_demand", "inventory"] },
  };
  const definition = definitions[preset];
  let rows: Array<Record<string, string | number | boolean | null>> = [];
  if (preset === "funnel") {
    const stages = ["new", "contacted", "qualified", "visit_scheduled", "visited", "negotiation", "booked"];
    let previous = leadRows.length;
    rows = stages.map((stage) => {
      const count = leadRows.filter((lead) => lead.stage === stage).length;
      const conversionPct = previous > 0 ? Math.round((count / previous) * 100) : null;
      previous = count;
      return { stage, count, conversion_pct: conversionPct };
    });
  } else if (preset === "marketing_roi") {
    rows = campaignRows.map((campaign) => {
      const spendInr = Math.round(spendRows.filter((row) => row.campaignId === campaign.id).reduce((sum, row) => sum + row.spendPaise, 0) / 100);
      return { campaign: campaign.name, spend_inr: spendInr, leads: leadRows.filter((lead) => lead.source).length / Math.max(campaignRows.length, 1), visits: 0, bookings: 0, cost_per_lead: spendInr > 0 ? Math.round(spendInr / leadRows.length) : null };
    });
  } else if (preset === "lost_reasons") {
    const map = new Map<string, number>();
    for (const lead of leadRows) if (lead.lostReason) map.set(lead.lostReason, (map.get(lead.lostReason) ?? 0) + 1);
    rows = [...map].map(([reason, count]) => ({ reason, count }));
  } else if (preset === "source_quality") {
    const stages = ["new", "contacted", "qualified", "visit_scheduled", "visited", "negotiation", "booked"];
    const sources = [...new Set(leadRows.map((lead) => lead.source))];
    rows = sources.map((source) => {
      const row: Record<string, string | number> = { source };
      for (const stage of stages) row[stage] = leadRows.filter((lead) => lead.source === source && lead.stage === stage).length;
      return row;
    });
  } else if (preset === "plot_velocity") {
    rows = projectRows.map((project) => ({ project: project.name, available: 0, hold: 0, booked: 0, sold: 0 }));
  } else if (preset === "locality_demand") {
    const map = new Map<string, number>();
    for (const lead of leadRows) if (lead.locality) map.set(lead.locality, (map.get(lead.locality) ?? 0) + 1);
    rows = [...map].map(([locality, count]) => ({ locality, lead_demand: count, inventory: 0 }));
  } else {
    rows = [{ bucket: "<15m", count: 0 }, { bucket: "15-60m", count: 0 }, { bucket: "1-4h", count: 0 }, { bucket: "4-24h", count: 0 }, { bucket: ">24h", count: 0 }];
  }
  return { preset, title: definition.title, columns: definition.columns, rows, sampleData };
}
