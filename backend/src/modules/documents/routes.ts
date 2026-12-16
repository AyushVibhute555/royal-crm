import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleGenerateBookingAck,
  handleGenerateCostSheet,
  handleGenerateProjectSampleDoc,
  handleListLeadDocuments,
} from "./controller.js";
import {
  bookingDocParamsSchema,
  costSheetBodySchema,
  downloadQuerySchema,
  leadDocsParamsSchema,
  leadDocumentsListResponseSchema,
  projectDocParamsSchema,
} from "./schemas.js";

const PDF_RATE_LIMIT = {
  rateLimit: {
    max: 30,
    timeWindow: "1 minute",
  },
};

export async function registerDocumentsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/api/documents/cost-sheet",
    {
      config: PDF_RATE_LIMIT,
      schema: {
        tags: ["Documents"],
        summary: "Generate indicative Cost Sheet PDF in memory (Owner/Manager/Agent own leads)",
        querystring: downloadQuerySchema,
        body: costSheetBodySchema,
      },
    },
    handleGenerateCostSheet,
  );

  typed.get(
    "/api/documents/bookings/:bookingId/acknowledgement",
    {
      config: PDF_RATE_LIMIT,
      schema: {
        tags: ["Documents"],
        summary: "Generate Booking Acknowledgement PDF in memory (Owner/Manager only)",
        params: bookingDocParamsSchema,
        querystring: downloadQuerySchema,
      },
    },
    handleGenerateBookingAck,
  );

  typed.get(
    "/api/documents/projects/:projectId/:kind",
    {
      config: PDF_RATE_LIMIT,
      schema: {
        tags: ["Documents"],
        summary: "Generate SAMPLE project document PDF in memory (Owner/Manager/Agent)",
        params: projectDocParamsSchema,
        querystring: downloadQuerySchema,
      },
    },
    handleGenerateProjectSampleDoc,
  );

  typed.get(
    "/api/documents/leads/:leadId",
    {
      schema: {
        tags: ["Documents"],
        summary: "List generated document metadata history for a lead",
        params: leadDocsParamsSchema,
        response: { 200: leadDocumentsListResponseSchema },
      },
    },
    handleListLeadDocuments,
  );
}
