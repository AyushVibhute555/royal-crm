import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCreateHold,
  handleExtendHold,
  handleGetPlotDetail,
  handleGetProjectDetail,
  handleListProjects,
  handleReleaseHold,
  handleUpdatePlotPrice,
  handleUpdateProjectRera,
} from "./controller.js";
import {
  createHoldBodySchema,
  extendHoldBodySchema,
  holdIdParamsSchema,
  holdMutationResponseSchema,
  plotDetailResponseSchema,
  plotIdParamsSchema,
  projectBoardQuerySchema,
  projectDetailResponseSchema,
  projectIdParamsSchema,
  projectSummarySchema,
  projectsListResponseSchema,
  releaseHoldBodySchema,
  updatePlotPriceBodySchema,
  updateReraBodySchema,
} from "./schemas.js";

export async function registerInventoryRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/inventory/projects",
    {
      schema: {
        tags: ["Inventory"],
        summary: "List projects with status counts, sales progress, RERA, and starting prices",
        response: { 200: projectsListResponseSchema },
      },
    },
    handleListProjects,
  );

  typed.get(
    "/api/inventory/projects/:projectId",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Project detail with plot board and farm parcels (role-scoped)",
        params: projectIdParamsSchema,
        querystring: projectBoardQuerySchema,
        response: { 200: projectDetailResponseSchema },
      },
    },
    handleGetProjectDetail,
  );

  typed.get(
    "/api/inventory/plots/:plotId",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Plot detail with role-scoped hold visibility",
        params: plotIdParamsSchema,
        response: { 200: plotDetailResponseSchema },
      },
    },
    handleGetPlotDetail,
  );

  typed.patch(
    "/api/inventory/projects/:projectId/rera",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Update project RERA status and number/declaration (Owner/Admin only, audited)",
        params: projectIdParamsSchema,
        body: updateReraBodySchema,
        response: { 200: projectSummarySchema },
      },
    },
    handleUpdateProjectRera,
  );

  typed.patch(
    "/api/inventory/plots/:plotId/price",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Update plot price per sq ft (Owner/Admin only, refused if booked/sold)",
        params: plotIdParamsSchema,
        body: updatePlotPriceBodySchema,
        response: { 200: plotDetailResponseSchema },
      },
    },
    handleUpdatePlotPrice,
  );

  typed.post(
    "/api/inventory/holds",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Place an inventory hold (48h default, row lock + advisory lock)",
        body: createHoldBodySchema,
        response: { 201: holdMutationResponseSchema },
      },
    },
    handleCreateHold,
  );

  typed.post(
    "/api/inventory/holds/:holdId/release",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Release an active inventory hold",
        params: holdIdParamsSchema,
        body: releaseHoldBodySchema,
        response: { 200: holdMutationResponseSchema },
      },
    },
    handleReleaseHold,
  );

  typed.post(
    "/api/inventory/holds/:holdId/extend",
    {
      schema: {
        tags: ["Inventory"],
        summary: "Extend an active hold up to 7-day (168h) total cap (Owner/Manager only)",
        params: holdIdParamsSchema,
        body: extendHoldBodySchema,
        response: { 200: holdMutationResponseSchema },
      },
    },
    handleExtendHold,
  );
}
