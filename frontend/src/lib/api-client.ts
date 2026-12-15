import createClient from "openapi-fetch";
import type { paths, components } from "./api-types";

export type ApiPaths = paths;
export type SessionResponse =
  paths["/api/session"]["get"]["responses"]["200"]["content"]["application/json"];
export type PublicConfigResponse =
  paths["/api/config"]["get"]["responses"]["200"]["content"]["application/json"];
export type DashboardOverviewResponse =
  paths["/api/dashboard/overview"]["get"]["responses"]["200"]["content"]["application/json"];
export type LeadsListResponse =
  paths["/api/leads"]["get"]["responses"]["200"]["content"]["application/json"];
export type AuditLogsListResponse =
  paths["/api/audit-logs"]["get"]["responses"]["200"]["content"]["application/json"];
export type ApiComponents = components;

export function createBrowserApiClient() {
  return createClient<paths>({
    baseUrl: "",
    credentials: "include",
  });
}
