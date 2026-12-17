import createClient from "openapi-fetch";
import type { paths, components } from "./api-types";

export type ApiPaths = paths;
export type SessionResponse =
  paths["/api/session"]["get"]["responses"]["200"]["content"]["application/json"];
export type PublicConfigResponse =
  paths["/api/config"]["get"]["responses"]["200"]["content"]["application/json"];
export type DashboardOverviewResponse =
  paths["/api/dashboard/overview"]["get"]["responses"]["200"]["content"]["application/json"];
export type ReportResponse =
  paths["/api/reports/{preset}"]["get"]["responses"]["200"]["content"]["application/json"];
export type LeadsListResponse =
  paths["/api/leads"]["get"]["responses"]["200"]["content"]["application/json"];
export type LeadItem = LeadsListResponse["items"][number];
export type LeadOptionsResponse =
  paths["/api/leads/options"]["get"]["responses"]["200"]["content"]["application/json"];
export type LeadDetailResponse =
  paths["/api/leads/{id}"]["get"]["responses"]["200"]["content"]["application/json"];
export type SavedViewItem =
  paths["/api/leads/views"]["get"]["responses"]["200"]["content"]["application/json"]["items"][number];
export type DuplicateCandidateItem =
  paths["/api/leads/{id}/duplicates"]["get"]["responses"]["200"]["content"]["application/json"]["items"][number];
export type RevealContactResponse =
  paths["/api/leads/{id}/reveal"]["post"]["responses"]["200"]["content"]["application/json"];
export type LeadTaskItem = LeadDetailResponse["tasks"][number];
export type LeadEventItem = LeadDetailResponse["timeline"][number];

export type CreateLeadBody = NonNullable<
  paths["/api/leads"]["post"]["requestBody"]
>["content"]["application/json"];
export type UpdateLeadBody = NonNullable<
  paths["/api/leads/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type BulkLeadsBody = NonNullable<
  paths["/api/leads/bulk"]["post"]["requestBody"]
>["content"]["application/json"];
export type MergeLeadBody = NonNullable<
  paths["/api/leads/{id}/merge"]["post"]["requestBody"]
>["content"]["application/json"];
export type CsvPreviewResponse =
  paths["/api/leads/import/preview"]["post"]["responses"]["200"]["content"]["application/json"];
export type CsvConfirmResponse =
  paths["/api/leads/import/confirm"]["post"]["responses"]["200"]["content"]["application/json"];
export type CsvExportBody = NonNullable<
  paths["/api/leads/export"]["post"]["requestBody"]
>["content"]["application/json"];
export type PipelineResponse =
  paths["/api/pipeline"]["get"]["responses"]["200"]["content"]["application/json"];
export type PipelineColumnItem = PipelineResponse["columns"][number];
export type PipelineCardItem = PipelineColumnItem["items"][number];
export type ProjectsListResponse =
  paths["/api/inventory/projects"]["get"]["responses"]["200"]["content"]["application/json"];
export type ProjectSummaryItem = ProjectsListResponse["items"][number];
export type ProjectDetailResponse =
  paths["/api/inventory/projects/{projectId}"]["get"]["responses"]["200"]["content"]["application/json"];
export type PlotItem = ProjectDetailResponse["plots"][number];
export type ParcelItem = ProjectDetailResponse["parcels"][number];
export type HoldMutationResponse =
  paths["/api/inventory/holds"]["post"]["responses"]["201"]["content"]["application/json"];

export type BookingsListResponse =
  paths["/api/bookings"]["get"]["responses"]["200"]["content"]["application/json"];
export type BookingSummaryItem = BookingsListResponse["items"][number];
export type BookingDetailResponse =
  paths["/api/bookings/{bookingId}"]["get"]["responses"]["200"]["content"]["application/json"];
export type BookingInstallmentItem = BookingDetailResponse["installments"][number];
export type PaymentLedgerRow = BookingDetailResponse["payments"][number];
export type BookingSettingsResponse =
  paths["/api/bookings/settings"]["get"]["responses"]["200"]["content"]["application/json"];
export type CreateBookingBody = NonNullable<
  paths["/api/bookings"]["post"]["requestBody"]
>["content"]["application/json"];
export type RecordPaymentBody = NonNullable<
  paths["/api/bookings/{bookingId}/payments"]["post"]["requestBody"]
>["content"]["application/json"];
export type ReversePaymentBody = NonNullable<
  paths["/api/bookings/{bookingId}/payments/{paymentId}/reverse"]["post"]["requestBody"]
>["content"]["application/json"];
export type CancelBookingBody = NonNullable<
  paths["/api/bookings/{bookingId}/cancel"]["post"]["requestBody"]
>["content"]["application/json"];
export type LeadDocumentsListResponse =
  paths["/api/documents/leads/{leadId}"]["get"]["responses"]["200"]["content"]["application/json"];
export type CostSheetBody = NonNullable<
  paths["/api/documents/cost-sheet"]["post"]["requestBody"]
>["content"]["application/json"];

export type AuditLogsListResponse =
  paths["/api/audit-logs"]["get"]["responses"]["200"]["content"]["application/json"];
export type LeadsSinceResponse =
  paths["/api/leads/since"]["get"]["responses"]["200"]["content"]["application/json"];
export type CampaignsListResponse =
  paths["/api/campaigns"]["get"]["responses"]["200"]["content"]["application/json"];
export type CampaignItem = CampaignsListResponse["items"][number];
export type CampaignDetailResponse =
  paths["/api/campaigns/{campaignId}"]["get"]["responses"]["200"]["content"]["application/json"];
export type CampaignPerformanceResponse =
  paths["/api/campaigns/performance"]["get"]["responses"]["200"]["content"]["application/json"];
export type AdSpendPreviewResponse =
  paths["/api/campaigns/ad-spend/import/preview"]["post"]["responses"]["200"]["content"]["application/json"];
export type LandingPagesListResponse =
  paths["/api/landing-pages"]["get"]["responses"]["200"]["content"]["application/json"];
export type LandingPageSummaryItem = LandingPagesListResponse["items"][number];
export type LandingPageDetailResponse =
  paths["/api/landing-pages/{id}"]["get"]["responses"]["200"]["content"]["application/json"];
export type LandingPageContent = LandingPageDetailResponse["contentJson"];
export type PublicLandingRenderResponse =
  paths["/api/public/landing-pages/{slug}"]["get"]["responses"]["200"]["content"]["application/json"];
export type PublicLandingSettingsResponse =
  paths["/api/landing-pages/settings"]["get"]["responses"]["200"]["content"]["application/json"];
export type PublicLegalResponse =
  paths["/api/public/legal"]["get"]["responses"]["200"]["content"]["application/json"];
export type IntegrationsStatusResponse =
  paths["/api/integrations/status"]["get"]["responses"]["200"]["content"]["application/json"];
export type IntegrationCardItem = IntegrationsStatusResponse["cards"][number];
export type IntegrationEventsResponse =
  paths["/api/integrations/events"]["get"]["responses"]["200"]["content"]["application/json"];
export type IntegrationEventItem = IntegrationEventsResponse["items"][number];
export type ReplayIntegrationEventResponse =
  paths["/api/integrations/events/{id}/replay"]["post"]["responses"]["200"]["content"]["application/json"];
export type CapiOverviewResponse =
  paths["/api/integrations/capi"]["get"]["responses"]["200"]["content"]["application/json"];
export type CapiEventItem = CapiOverviewResponse["items"][number];
export type SimulationActionResponse =
  paths["/api/integrations/simulate/meta-lead"]["post"]["responses"]["200"]["content"]["application/json"];
export type InboxUnreadCountResponse =
  paths["/api/inbox/unread-count"]["get"]["responses"]["200"]["content"]["application/json"];
export type InboxConversationsResponse =
  paths["/api/inbox/conversations"]["get"]["responses"]["200"]["content"]["application/json"];
export type InboxConversationItem = InboxConversationsResponse["items"][number];
export type InboxDetailResponse =
  paths["/api/inbox/conversations/{id}"]["get"]["responses"]["200"]["content"]["application/json"];
export type InboxMessageItem = InboxDetailResponse["messages"][number];
export type InboxTemplatesResponse =
  paths["/api/inbox/templates"]["get"]["responses"]["200"]["content"]["application/json"];
export type InboxTemplateItem = InboxTemplatesResponse["items"][number];
export type InboxSavedRepliesResponse =
  paths["/api/inbox/saved-replies"]["get"]["responses"]["200"]["content"]["application/json"];
export type InboxSavedReplyItem = InboxSavedRepliesResponse["items"][number];
export type AutomationRulesResponse =
  paths["/api/automations/rules"]["get"]["responses"]["200"]["content"]["application/json"];
export type AutomationRuleItem = AutomationRulesResponse["items"][number];
export type DryRunRuleResponse =
  paths["/api/automations/rules/{id}/dry-run"]["post"]["responses"]["200"]["content"]["application/json"];
export type AutomationRunsResponse =
  paths["/api/automations/runs"]["get"]["responses"]["200"]["content"]["application/json"];
export type AutomationRunItem = AutomationRunsResponse["items"][number];
export type ScheduledJobsResponse =
  paths["/api/automations/jobs"]["get"]["responses"]["200"]["content"]["application/json"];
export type ScheduledJobItem = ScheduledJobsResponse["items"][number];
export type SlaSettingsResponse =
  paths["/api/automations/sla-settings"]["get"]["responses"]["200"]["content"]["application/json"];
export type NotificationsListResponse =
  paths["/api/notifications"]["get"]["responses"]["200"]["content"]["application/json"];
export type NotificationItem = NotificationsListResponse["items"][number];
export type VisitsListResponse =
  paths["/api/visits"]["get"]["responses"]["200"]["content"]["application/json"];
export type SiteVisitItem = VisitsListResponse["items"][number];
export type CreateVisitBody = NonNullable<
  paths["/api/visits"]["post"]["requestBody"]
>["content"]["application/json"];
export type UpdateVisitOutcomeBody = NonNullable<
  paths["/api/visits/{id}/outcome"]["patch"]["requestBody"]
>["content"]["application/json"];
export type CreateVisitFeedbackBody = NonNullable<
  paths["/api/visits/{id}/feedback"]["post"]["requestBody"]
>["content"]["application/json"];
export type EventsListResponse =
  paths["/api/events"]["get"]["responses"]["200"]["content"]["application/json"];
export type EventSummaryItem = EventsListResponse["items"][number];
export type EventDetailResponse =
  paths["/api/events/{id}"]["get"]["responses"]["200"]["content"]["application/json"];
export type EventRegistrationItem = EventDetailResponse["registrations"][number];
export type CreateEventBody = NonNullable<
  paths["/api/events"]["post"]["requestBody"]
>["content"]["application/json"];
export type CreateEventResponse =
  paths["/api/events"]["post"]["responses"]["201"]["content"]["application/json"];
export type PublicEventInfoResponse =
  paths["/api/public/checkin/{eventId}"]["get"]["responses"]["200"]["content"]["application/json"];
export type PublicCheckinLookupResponse =
  paths["/api/public/checkin/{eventId}/lookup"]["post"]["responses"]["200"]["content"]["application/json"];
export type PublicCheckinConfirmResponse =
  paths["/api/public/checkin/{eventId}/confirm"]["post"]["responses"]["200"]["content"]["application/json"];
export type RuntimeConfigResponse =
  paths["/api/config"]["get"]["responses"]["200"]["content"]["application/json"];
export type ApiComponents = components;

export function createBrowserApiClient() {
  return createClient<paths>({
    baseUrl: "",
    credentials: "include",
  });
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (
    error &&
    typeof error === "object" &&
    "error" in error &&
    error.error &&
    typeof error.error === "object" &&
    "message" in error.error &&
    typeof error.error.message === "string"
  ) {
    return error.error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
