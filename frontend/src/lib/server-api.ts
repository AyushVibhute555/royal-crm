import { headers } from "next/headers";
import createClient from "openapi-fetch";
import type {
  ApiPaths,
  DashboardOverviewResponse,
  PublicConfigResponse,
  SessionResponse,
  ReportResponse,
} from "./api-client";
import { getServerBackendUrl } from "./env";

export async function createServerApiClient() {
  const incomingHeaders = await headers();
  const cookie = incomingHeaders.get("cookie") ?? "";
  const xff = incomingHeaders.get("x-forwarded-for");

  return createClient<ApiPaths>({
    baseUrl: getServerBackendUrl(),
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(xff ? { "x-forwarded-for": xff } : {}),
    },
    fetch: (input: Request) =>
      fetch(input, {
        cache: "no-store",
      }),
  });
}

export async function fetchServerSession(): Promise<SessionResponse | null> {
  const client = await createServerApiClient();
  try {
    const { data, response } = await client.GET("/api/session");
    if (!response.ok || !data) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function fetchServerPublicConfig(): Promise<PublicConfigResponse> {
  const client = await createServerApiClient();
  try {
    const { data, response } = await client.GET("/api/config");
    if (response.ok && data) {
      return data;
    }
  } catch {
    // Fallback when backend is offline during build/startup
  }
  return {
    demoMode: false,
    demoTimeScale: 1,
    whatsappMode: "simulated",
    metaCapiMode: "simulated",
    metaGraphVersion: "v27.0",
  };
}

export async function fetchDashboardOverview(params?: { startDate?: string; endDate?: string }): Promise<DashboardOverviewResponse | null> {
  const client = await createServerApiClient();
  const { data, response } = await client.GET("/api/dashboard/overview", {
    params: {
      query: params,
    },
  });
  if (!response.ok || !data) {
    return null;
  }
  return data;
}

export async function fetchReport(preset: string): Promise<ReportResponse | null> {
  const client = await createServerApiClient();
  const { data, response } = await client.GET("/api/reports/{preset}", {
    params: {
      path: { preset: preset as "marketing_roi" | "funnel" | "agent_performance" | "response_times" | "lost_reasons" | "source_quality" | "plot_velocity" | "locality_demand" },
    },
  });
  if (!response.ok || !data) return null;
  return data;
}
