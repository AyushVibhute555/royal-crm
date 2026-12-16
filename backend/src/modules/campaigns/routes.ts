import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleConfirmAdSpendCsv,
  handleCreateCampaign,
  handleCreateCreative,
  handleGetCampaignDetail,
  handleGetCampaignPerformance,
  handleListCampaigns,
  handlePreviewAdSpendCsv,
  handleSyncMockAdSpend,
  handleUpdateCampaign,
} from "./controller.js";
import {
  adSpendConfirmBodySchema,
  adSpendPreviewResponseSchema,
  campaignDetailResponseSchema,
  campaignIdParamsSchema,
  campaignsListResponseSchema,
  createCampaignBodySchema,
  createCreativeBodySchema,
  creativeItemSchema,
  performanceQuerySchema,
  performanceResponseSchema,
  updateCampaignBodySchema,
} from "./schemas.js";

export async function registerCampaignsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/campaigns/performance",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "SQL campaign, creative & locality performance metrics (zero PII)",
        querystring: performanceQuerySchema,
        response: { 200: performanceResponseSchema },
      },
    },
    handleGetCampaignPerformance,
  );

  typed.get(
    "/api/campaigns",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "List campaigns with UTM keys and external IDs",
        response: { 200: campaignsListResponseSchema },
      },
    },
    handleListCampaigns,
  );

  typed.post(
    "/api/campaigns",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "Create a campaign (Owner/Manager/Marketing)",
        body: createCampaignBodySchema,
        response: { 201: campaignDetailResponseSchema },
      },
    },
    handleCreateCampaign,
  );

  typed.get(
    "/api/campaigns/:campaignId",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "Get campaign detail, creatives, and recent daily spend",
        params: campaignIdParamsSchema,
        response: { 200: campaignDetailResponseSchema },
      },
    },
    handleGetCampaignDetail,
  );

  typed.patch(
    "/api/campaigns/:campaignId",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "Update campaign fields or utmKey",
        params: campaignIdParamsSchema,
        body: updateCampaignBodySchema,
        response: { 200: campaignDetailResponseSchema },
      },
    },
    handleUpdateCampaign,
  );

  typed.post(
    "/api/campaigns/:campaignId/creatives",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "Add creative variant under a campaign",
        params: campaignIdParamsSchema,
        body: createCreativeBodySchema,
        response: { 201: creativeItemSchema },
      },
    },
    handleCreateCreative,
  );

  typed.post(
    "/api/campaigns/ad-spend/import/preview",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["Campaigns"],
        summary: "Preview daily ad-spend CSV import (2 MB cap, in-memory)",
        response: { 200: adSpendPreviewResponseSchema },
      },
    },
    handlePreviewAdSpendCsv,
  );

  typed.post(
    "/api/campaigns/ad-spend/import/confirm",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "Idempotently upsert validated ad-spend rows (paise)",
        body: adSpendConfirmBodySchema,
        response: { 200: z.object({ upsertedCount: z.number().int() }) },
      },
    },
    handleConfirmAdSpendCsv,
  );

  typed.post(
    "/api/campaigns/ad-spend/sync-mock",
    {
      schema: {
        tags: ["Campaigns"],
        summary: "DEMO_MODE-only simulated daily spend sync",
        response: {
          200: z.object({
            upserted: z.number().int(),
            spendDate: z.string(),
            label: z.literal("Simulated"),
          }),
        },
      },
    },
    handleSyncMockAdSpend,
  );
}
