"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBrowserApiClient,
  extractApiErrorMessage,
  type LandingPageContent,
} from "@/lib/api-client";

export const landingPageKeys = {
  all: ["landing-pages"] as const,
  list: () => ["landing-pages", "list"] as const,
  detail: (id: string) => ["landing-pages", "detail", id] as const,
  preview: (id: string) => ["landing-pages", "preview", id] as const,
  settings: () => ["landing-pages", "settings"] as const,
};

export function useLandingPagesListQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: landingPageKeys.list(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/landing-pages");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load landing pages"),
        );
      }
      return data;
    },
  });
}

export function useLandingPageDetailQuery(id: string | null) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: landingPageKeys.detail(id ?? "none"),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/landing-pages/{id}", {
        params: { path: { id: id! } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load landing page detail"),
        );
      }
      return data;
    },
    enabled: Boolean(id),
  });
}

export function useLandingPagePreviewQuery(id: string) {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: landingPageKeys.preview(id),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/landing-pages/{id}/preview", {
        params: { path: { id } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load draft preview"),
        );
      }
      return data;
    },
    enabled: Boolean(id),
  });
}

export function usePublicLandingSettingsQuery() {
  const api = createBrowserApiClient();
  return useQuery({
    queryKey: landingPageKeys.settings(),
    queryFn: async () => {
      const { data, error } = await api.GET("/api/landing-pages/settings");
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Unable to load public settings"),
        );
      }
      return data;
    },
  });
}

export function useUpdatePublicLandingSettingsMutation() {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      publicWhatsappNumber?: string | null;
      consentVersion?: string;
      enquiryNoticeText?: string;
      marketingNoticeText?: string;
    }) => {
      const { data, error } = await api.PUT("/api/landing-pages/settings", {
        body,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to update settings"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: landingPageKeys.all });
    },
  });
}

export function useCreateLandingPageMutation() {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      slug: string;
      title: string;
      template: "plotted_layout" | "farm_land" | "nri_investor";
      language: "en" | "kn" | "hi";
      projectId?: string | null;
      campaignId?: string | null;
      contentJson: LandingPageContent;
    }) => {
      const { data, error } = await api.POST("/api/landing-pages", { body });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to create landing page"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: landingPageKeys.all });
    },
  });
}

export function useUpdateLandingPageMutation(id: string) {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async (body: {
      slug?: string;
      title?: string;
      template?: "plotted_layout" | "farm_land" | "nri_investor";
      language?: "en" | "kn" | "hi";
      projectId?: string | null;
      campaignId?: string | null;
      contentJson?: LandingPageContent;
    }) => {
      const { data, error } = await api.PATCH("/api/landing-pages/{id}", {
        params: { path: { id } },
        body,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to save landing page draft"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: landingPageKeys.all });
    },
  });
}

export function usePublishLandingPageMutation(id: string) {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST("/api/landing-pages/{id}/publish", {
        params: { path: { id } },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Publish refused (check project RERA status)"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: landingPageKeys.all });
    },
  });
}

export function useUnpublishLandingPageMutation(id: string) {
  const qc = useQueryClient();
  const api = createBrowserApiClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST(
        "/api/landing-pages/{id}/unpublish",
        { params: { path: { id } } },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, "Failed to unpublish landing page"),
        );
      }
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: landingPageKeys.all });
    },
  });
}

export function buildBlankLandingContent(): LandingPageContent {
  return {
    themeAccent: "emerald",
    hero: {
      eyebrow: {
        en: "Bengaluru Corridor · Verified Plots",
        kn: "ಬೆಂಗಳೂರು ಕಾರಿಡಾರ್ · ಪರಿಶೀಲಿತ ನಿವೇಶನಗಳು",
      },
      headline: {
        en: "Clear-Title Gated Plots with Ready Infrastructure",
        kn: "ಸಿದ್ಧ ಮೂಲಸೌಕರ್ಯದೊಂದಿಗೆ ಸ್ಪಷ್ಟ ಹಕ್ಕುಪತ್ರ ನಿವೇಶನಗಳು",
      },
      subheadline: {
        en: "40ft concrete roads, underground electricity, and weekend guided site visits.",
        kn: "40 ಅಡಿ ಕಾಂಕ್ರೀಟ್ ರಸ್ತೆಗಳು, ಭೂಗತ ವಿದ್ಯುತ್ ಮತ್ತು ವಾರಾಂತ್ಯದ ಸ್ಥಳ ಭೇಟಿ ಸೌಲಭ್ಯ.",
      },
      ctaLabel: {
        en: "Download Layout & Price Sheet",
        kn: "ನಕ್ಷೆ ಮತ್ತು ದರ ಪಟ್ಟಿ ಪಡೆಯಿರಿ",
      },
      imageKey: "hero-plotted-layout",
    },
    emiDefaults: {
      enabled: true,
      defaultPriceInr: 4500000,
      defaultDownPaymentPercent: 20,
      defaultInterestRatePct: 8.75,
      defaultTenureYears: 15,
    },
    formConfig: {
      title: {
        en: "Book a Site Visit",
        kn: "ಸ್ಥಳ ಭೇಟಿಗಾಗಿ ನೋಂದಾಯಿಸಿ",
      },
      subtitle: {
        en: "Direct developer sales desk • Zero brokerage",
        kn: "ನೇರ ಡೆವಲಪರ್ ತಂಡ • ಶೂನ್ಯ ದಲ್ಲಾಳಿ",
      },
      submitLabel: {
        en: "Submit Enquiry",
        kn: "ವಿಚಾರಣೆ ಕಳುಹಿಸಿ",
      },
      thankYouTitle: {
        en: "Thank you for your enquiry!",
        kn: "ನಿಮ್ಮ ವಿಚಾರಣೆಗೆ ಧನ್ಯವಾದಗಳು!",
      },
      thankYouMessage: {
        en: "Our property advisor will contact you shortly.",
        kn: "ನಮ್ಮ ಸಲಹೆಗಾರರು ಶೀಘ್ರದಲ್ಲೇ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸುತ್ತಾರೆ.",
      },
    },
    kannadaReviewNote:
      "Needs native-speaker review before final print/external launch",
    sections: [
      {
        id: "highlights",
        type: "hero_highlights",
        heading: {
          en: "Key Project Highlights",
          kn: "ಯೋಜನೆಯ ಮುಖ್ಯಾಂಶಗಳು",
        },
        body: {
          en: "Approved residential plotting with demarcated boundaries and civic parks.",
          kn: "ಗಡಿ ಗುರುತಿಸಿದ ಮತ್ತು ಉದ್ಯಾನವನ ಸೌಲಭ್ಯವಿರುವ ಅನುಮೋದಿತ ನಿವೇಶನಗಳು.",
        },
        items: [
          {
            en: "Immediate registration & transparent legal verification packet",
            kn: "ತಕ್ಷಣದ ನೋಂದಣಿ ಮತ್ತು ಪಾರದರ್ಶಕ ಕಾನೂನು ದಾಖಲೆಗಳು",
          },
          {
            en: "Underground power lines & water connection to every plot",
            kn: "ಪ್ರತಿ ನಿವೇಶನಕ್ಕೂ ಭೂಗತ ವಿದ್ಯುತ್ ಮತ್ತು ನೀರಿನ ಸಂಪರ್ಕ",
          },
        ],
      },
    ],
  };
}
