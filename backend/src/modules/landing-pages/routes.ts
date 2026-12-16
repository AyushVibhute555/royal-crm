import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  handleCreateLandingPage,
  handleGetLandingPageDetail,
  handleGetLandingPagePreview,
  handleGetPublicLandingSettings,
  handleListLandingPages,
  handlePublishLandingPage,
  handleUnpublishLandingPage,
  handleUpdateLandingPage,
  handleUpdatePublicLandingSettings,
} from "./controller.js";
import {
  createLandingPageBodySchema,
  landingPageDetailSchema,
  landingPageIdParamsSchema,
  landingPagesListResponseSchema,
  publicLandingRenderSchema,
  publicLandingSettingsSchema,
  updateLandingPageBodySchema,
  updatePublicLandingSettingsBodySchema,
} from "./schemas.js";

export async function registerLandingPagesRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/landing-pages/settings",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Get public WhatsApp number and consent notice settings",
        response: { 200: publicLandingSettingsSchema },
      },
    },
    handleGetPublicLandingSettings,
  );

  typed.put(
    "/api/landing-pages/settings",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Update public WhatsApp number and consent notice settings",
        body: updatePublicLandingSettingsBodySchema,
        response: { 200: publicLandingSettingsSchema },
      },
    },
    handleUpdatePublicLandingSettings,
  );

  typed.get(
    "/api/landing-pages",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "List landing pages with view/submission analytics",
        response: { 200: landingPagesListResponseSchema },
      },
    },
    handleListLandingPages,
  );

  typed.post(
    "/api/landing-pages",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Create a draft landing page (structured JSON only)",
        body: createLandingPageBodySchema,
        response: { 201: landingPageDetailSchema },
      },
    },
    handleCreateLandingPage,
  );

  typed.get(
    "/api/landing-pages/:id",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Get draft and published landing page detail",
        params: landingPageIdParamsSchema,
        response: { 200: landingPageDetailSchema },
      },
    },
    handleGetLandingPageDetail,
  );

  typed.get(
    "/api/landing-pages/:id/preview",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Authenticated draft preview payload for the shared landing renderer",
        params: landingPageIdParamsSchema,
        response: { 200: publicLandingRenderSchema },
      },
    },
    handleGetLandingPagePreview,
  );

  typed.patch(
    "/api/landing-pages/:id",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Save draft updates (never changes live public snapshot)",
        params: landingPageIdParamsSchema,
        body: updateLandingPageBodySchema,
        response: { 200: landingPageDetailSchema },
      },
    },
    handleUpdateLandingPage,
  );

  typed.post(
    "/api/landing-pages/:id/publish",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Publish current draft to public snapshot (with RERA guard)",
        params: landingPageIdParamsSchema,
        response: { 200: landingPageDetailSchema },
      },
    },
    handlePublishLandingPage,
  );

  typed.post(
    "/api/landing-pages/:id/unpublish",
    {
      schema: {
        tags: ["Landing Pages"],
        summary: "Unpublish landing page",
        params: landingPageIdParamsSchema,
        response: { 200: landingPageDetailSchema },
      },
    },
    handleUnpublishLandingPage,
  );
}
