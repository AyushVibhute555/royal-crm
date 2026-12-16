import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleAddLeadNote,
  handleBulkLeads,
  handleCreateLead,
  handleCreateLeadTask,
  handleCreateSavedView,
  handleDeleteLeadTask,
  handleDeleteSavedView,
  handleGetLeadDetail,
  handleGetLeadDuplicates,
  handleGetLeadOptions,
  handleGetLeadsSince,
  handleListLeads,
  handleListLeadTasks,
  handleListSavedViews,
  handleMergeLead,
  handleRevealLeadContact,
  handleUpdateLead,
  handleUpdateLeadTask,
} from "./controller.js";
import {
  handleConfirmCsvImport,
  handleDownloadSampleCsv,
  handleExportLeadsCsv,
  handlePreviewCsvImport,
} from "./csv-controller.js";
import {
  bulkLeadsBodySchema,
  bulkLeadsResponseSchema,
  createLeadBodySchema,
  createLeadResponseSchema,
  createNoteBodySchema,
  createSavedViewBodySchema,
  createTaskBodySchema,
  csvConfirmResponseSchema,
  csvExportBodySchema,
  csvPreviewResponseSchema,
  duplicateCandidateSchema,
  leadDetailResponseSchema,
  leadEventItemSchema,
  leadIdParamsSchema,
  leadOptionsResponseSchema,
  leadsSinceQuerySchema,
  leadsSinceResponseSchema,
  listLeadsQuerySchema,
  listLeadsResponseSchema,
  mergeLeadBodySchema,
  revealContactBodySchema,
  revealContactResponseSchema,
  savedViewSchema,
  taskIdParamsSchema,
  taskItemSchema,
  updateLeadBodySchema,
  updateTaskBodySchema,
  viewIdParamsSchema,
} from "./schemas.js";

export async function registerLeadsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/leads",
    {
      schema: {
        tags: ["Leads"],
        summary: "Paginated, filtered, role-scoped leads with server-side masking",
        querystring: listLeadsQuerySchema,
        response: { 200: listLeadsResponseSchema },
      },
    },
    handleListLeads,
  );

  typed.post(
    "/api/leads",
    {
      schema: {
        tags: ["Leads"],
        summary: "Create a lead or log a re-enquiry if phone/email matches",
        body: createLeadBodySchema,
        response: {
          200: createLeadResponseSchema,
          201: createLeadResponseSchema,
        },
      },
    },
    handleCreateLead,
  );

  typed.get(
    "/api/leads/options",
    {
      schema: {
        tags: ["Leads"],
        summary: "Filter and form options for leads",
        response: { 200: leadOptionsResponseSchema },
      },
    },
    handleGetLeadOptions,
  );

  typed.get(
    "/api/leads/since",
    {
      schema: {
        tags: ["Leads"],
        summary: "Count new leads visible to the caller created since timestamp (zero PII)",
        querystring: leadsSinceQuerySchema,
        response: { 200: leadsSinceResponseSchema },
      },
    },
    handleGetLeadsSince,
  );

  typed.get(
    "/api/leads/import/sample",
    {
      schema: {
        tags: ["Leads"],
        summary: "Download sample CSV template for lead import",
      },
    },
    handleDownloadSampleCsv,
  );

  typed.post(
    "/api/leads/import/preview",
    {
      config: { rateLimit: { max: 15, timeWindow: "1 minute" } },
      schema: {
        tags: ["Leads"],
        summary: "Preview, map, validate, and dedupe a CSV lead upload (Owner/Manager)",
        response: { 200: csvPreviewResponseSchema },
      },
    },
    handlePreviewCsvImport,
  );

  typed.post(
    "/api/leads/import/confirm",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["Leads"],
        summary: "Confirm transactional CSV lead import with error report (Owner/Manager)",
        response: { 200: csvConfirmResponseSchema },
      },
    },
    handleConfirmCsvImport,
  );

  typed.post(
    "/api/leads/export",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["Leads"],
        summary:
          "Export filtered leads CSV (Owner/Admin only, audited, formula-safe, 5,000-row cap)",
        body: csvExportBodySchema,
      },
    },
    handleExportLeadsCsv,
  );

  typed.get(
    "/api/leads/views",
    {
      schema: {
        tags: ["Leads"],
        summary: "List saved lead table views",
        response: {
          200: z.object({ items: z.array(savedViewSchema) }),
        },
      },
    },
    handleListSavedViews,
  );

  typed.post(
    "/api/leads/views",
    {
      schema: {
        tags: ["Leads"],
        summary: "Create a saved lead view",
        body: createSavedViewBodySchema,
        response: { 201: savedViewSchema },
      },
    },
    handleCreateSavedView,
  );

  typed.delete(
    "/api/leads/views/:viewId",
    {
      schema: {
        tags: ["Leads"],
        summary: "Delete a saved lead view",
        params: viewIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleDeleteSavedView,
  );

  typed.post(
    "/api/leads/bulk",
    {
      schema: {
        tags: ["Leads"],
        summary: "Bulk assign, change stage, or tag leads",
        body: bulkLeadsBodySchema,
        response: { 200: bulkLeadsResponseSchema },
      },
    },
    handleBulkLeads,
  );

  typed.get(
    "/api/leads/:id",
    {
      schema: {
        tags: ["Leads"],
        summary: "Get lead detail, attribution, tasks, notes, and timeline",
        params: leadIdParamsSchema,
        response: { 200: leadDetailResponseSchema },
      },
    },
    handleGetLeadDetail,
  );

  typed.patch(
    "/api/leads/:id",
    {
      schema: {
        tags: ["Leads"],
        summary: "Update lead fields, stage (Lost requires reason), owner, or tags",
        params: leadIdParamsSchema,
        body: updateLeadBodySchema,
        response: { 200: leadDetailResponseSchema },
      },
    },
    handleUpdateLead,
  );

  typed.post(
    "/api/leads/:id/reveal",
    {
      schema: {
        tags: ["Leads"],
        summary: "Reveal masked phone/email (logged to audit_logs, 25/day limit)",
        params: leadIdParamsSchema,
        body: revealContactBodySchema,
        response: { 200: revealContactResponseSchema },
      },
    },
    handleRevealLeadContact,
  );

  typed.post(
    "/api/leads/:id/notes",
    {
      schema: {
        tags: ["Leads"],
        summary: "Add a note to a lead timeline",
        params: leadIdParamsSchema,
        body: createNoteBodySchema,
        response: { 201: leadEventItemSchema },
      },
    },
    handleAddLeadNote,
  );

  typed.get(
    "/api/leads/:id/tasks",
    {
      schema: {
        tags: ["Leads"],
        summary: "List tasks for a lead",
        params: leadIdParamsSchema,
        response: { 200: z.object({ items: z.array(taskItemSchema) }) },
      },
    },
    handleListLeadTasks,
  );

  typed.post(
    "/api/leads/:id/tasks",
    {
      schema: {
        tags: ["Leads"],
        summary: "Create a task for a lead",
        params: leadIdParamsSchema,
        body: createTaskBodySchema,
        response: { 201: taskItemSchema },
      },
    },
    handleCreateLeadTask,
  );

  typed.patch(
    "/api/leads/:id/tasks/:taskId",
    {
      schema: {
        tags: ["Leads"],
        summary: "Update or complete a lead task",
        params: taskIdParamsSchema,
        body: updateTaskBodySchema,
        response: { 200: taskItemSchema },
      },
    },
    handleUpdateLeadTask,
  );

  typed.delete(
    "/api/leads/:id/tasks/:taskId",
    {
      schema: {
        tags: ["Leads"],
        summary: "Delete a lead task",
        params: taskIdParamsSchema,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    handleDeleteLeadTask,
  );

  typed.get(
    "/api/leads/:id/duplicates",
    {
      schema: {
        tags: ["Leads"],
        summary: "Find exact and pg_trgm fuzzy duplicate candidates",
        params: leadIdParamsSchema,
        response: {
          200: z.object({
            items: z.array(duplicateCandidateSchema),
            restrictedWarning: z.string().nullable().default(null),
          }),
        },
      },
    },
    handleGetLeadDuplicates,
  );

  typed.post(
    "/api/leads/:id/merge",
    {
      schema: {
        tags: ["Leads"],
        summary: "Merge a duplicate lead with field choices and combined timeline",
        params: leadIdParamsSchema,
        body: mergeLeadBodySchema,
        response: { 200: leadDetailResponseSchema },
      },
    },
    handleMergeLead,
  );
}
