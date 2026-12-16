import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCreateVisit,
  handleListLeadVisits,
  handleListVisits,
  handleSubmitVisitFeedback,
  handleUpdateVisitOutcome,
} from "./controller.js";
import {
  createVisitBodySchema,
  createVisitFeedbackBodySchema,
  listVisitsQuerySchema,
  listVisitsResponseSchema,
  siteVisitItemSchema,
  updateVisitOutcomeBodySchema,
  visitFeedbackItemSchema,
  visitIdParamsSchema,
  visitLeadIdParamsSchema,
} from "./schemas.js";

export async function registerVisitsRoutes(app: FastifyInstance): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/visits",
    {
      schema: {
        tags: ["Visits"],
        summary: "List site visits with role scoping, capacity info & feedback",
        querystring: listVisitsQuerySchema,
        response: { 200: listVisitsResponseSchema },
      },
    },
    handleListVisits,
  );

  typed.get(
    "/api/visits/lead/:leadId",
    {
      schema: {
        tags: ["Visits"],
        summary: "List site visits for a specific accessible lead",
        params: visitLeadIdParamsSchema,
        response: { 200: z.object({ items: z.array(siteVisitItemSchema) }) },
      },
    },
    handleListLeadVisits,
  );

  typed.post(
    "/api/visits",
    {
      schema: {
        tags: ["Visits"],
        summary: "Schedule a site visit with slot capacity check & stage advance",
        body: createVisitBodySchema,
        response: { 201: siteVisitItemSchema },
      },
    },
    handleCreateVisit,
  );

  typed.patch(
    "/api/visits/:id/outcome",
    {
      schema: {
        tags: ["Visits"],
        summary: "Update site visit outcome (attended -> visited, no_show recovery)",
        params: visitIdParamsSchema,
        body: updateVisitOutcomeBodySchema,
        response: { 200: siteVisitItemSchema },
      },
    },
    handleUpdateVisitOutcome,
  );

  typed.post(
    "/api/visits/:id/feedback",
    {
      schema: {
        tags: ["Visits"],
        summary: "Submit post-visit rating & feedback notes",
        params: visitIdParamsSchema,
        body: createVisitFeedbackBodySchema,
        response: { 201: visitFeedbackItemSchema },
      },
    },
    handleSubmitVisitFeedback,
  );
}
