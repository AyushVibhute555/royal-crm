import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { publicLandingRenderSchema } from "../landing-pages/schemas.js";
import {
  handleDemoClientIp,
  handleGetPublicLegal,
  handleGetPublishedLandingPage,
  handleIssuePublicFormToken,
  handleSubmitPublicEnquiry,
  handleTrackPublicView,
} from "./controller.js";
import {
  demoClientIpResponseSchema,
  publicLegalResponseSchema,
  publicSlugParamsSchema,
  publicSubmitBodySchema,
  publicSubmitResponseSchema,
  publicTokenResponseSchema,
  publicViewResponseSchema,
} from "./schemas.js";

const TEN_KB_BODY_LIMIT = 10 * 1024;

export async function registerPublicCaptureRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/public/landing-pages/:slug",
    {
      schema: {
        tags: ["Public"],
        summary: "Get published landing page snapshot (never drafts; cacheable 60s)",
        params: publicSlugParamsSchema,
        response: { 200: publicLandingRenderSchema },
      },
    },
    handleGetPublishedLandingPage,
  );

  typed.post(
    "/api/public/landing-pages/:slug/token",
    {
      config: {
        rateLimit: { max: 40, timeWindow: "1 minute" },
      },
      schema: {
        tags: ["Public"],
        summary: "Issue HMAC-signed anti-abuse form token (no-store)",
        params: publicSlugParamsSchema,
        response: { 200: publicTokenResponseSchema },
      },
    },
    handleIssuePublicFormToken,
  );

  typed.post(
    "/api/public/landing-pages/:slug/view",
    {
      config: {
        rateLimit: {
          max: 15,
          timeWindow: "1 minute",
          keyGenerator: (req) =>
            `lp-view:${req.ip}:${(req.params as { slug?: string })?.slug ?? "unknown"}`,
        },
      },
      schema: {
        tags: ["Public"],
        summary: "Count landing page view (ignores bots, rate-limited per IP and slug)",
        params: publicSlugParamsSchema,
        response: { 200: publicViewResponseSchema },
      },
    },
    handleTrackPublicView,
  );

  typed.post(
    "/api/public/landing-pages/:slug/submit",
    {
      bodyLimit: TEN_KB_BODY_LIMIT,
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: (req) => `lp-submit:${req.ip}`,
        },
      },
      schema: {
        tags: ["Public"],
        summary:
          "Public lead enquiry capture (10 KB max, IP + DB phone rate limits, dedupe, zero PII response)",
        params: publicSlugParamsSchema,
        body: publicSubmitBodySchema,
        response: { 200: publicSubmitResponseSchema },
      },
    },
    handleSubmitPublicEnquiry,
  );

  typed.get(
    "/api/public/legal",
    {
      schema: {
        tags: ["Public"],
        summary: "Public privacy & terms template text with current notice version",
        response: { 200: publicLegalResponseSchema },
      },
    },
    handleGetPublicLegal,
  );

  typed.get(
    "/api/demo/client-ip",
    {
      schema: {
        tags: ["Demo"],
        summary: "DEMO_MODE diagnostic: shows client IP seen by Fastify and TRUSTED_PROXY_HOPS",
        response: { 200: demoClientIpResponseSchema },
      },
    },
    handleDemoClientIp,
  );
}
