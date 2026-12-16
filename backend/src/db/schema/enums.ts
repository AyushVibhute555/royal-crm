import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "owner_admin",
  "manager",
  "agent",
  "marketing",
]);

export const areaUnitEnum = pgEnum("area_unit", [
  "sqft",
  "sqyd",
  "sqm",
  "guntha",
  "cent",
  "acre",
]);

export const languageEnum = pgEnum("preferred_language", ["en", "kn", "hi"]);

export const buyerTypeEnum = pgEnum("buyer_type", [
  "end_user",
  "investor",
  "nri",
  "weekend_home",
]);

export const leadStageEnum = pgEnum("lead_stage", [
  "new",
  "contacted",
  "qualified",
  "visit_scheduled",
  "visited",
  "negotiation",
  "booked",
  "lost",
]);

export const leadStatusEnum = pgEnum("lead_status", [
  "active",
  "won",
  "lost",
  "archived",
]);

export const scoreBandEnum = pgEnum("score_band", ["hot", "warm", "cold"]);

export const projectTypeEnum = pgEnum("project_type", [
  "plotted_layout",
  "farm_land",
]);

export const reraStatusEnum = pgEnum("rera_status", [
  "registered",
  "not_applicable",
]);

export const inventoryStatusEnum = pgEnum("inventory_status", [
  "available",
  "hold",
  "booked",
  "sold",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "confirmed",
  "cancelled",
]);

export const paymentEntryTypeEnum = pgEnum("payment_entry_type", [
  "payment",
  "reversal",
]);

export const paymentModeEnum = pgEnum("payment_mode", [
  "upi",
  "neft_rtgs",
  "cheque",
  "card",
  "other",
]);

export const documentTypeEnum = pgEnum("document_type", [
  "cost_sheet",
  "booking_acknowledgement",
  "project_brochure",
  "project_layout_sheet",
  "project_approvals_checklist",
]);

export const campaignChannelEnum = pgEnum("campaign_channel", [
  "meta",
  "linkedin",
  "google",
  "offline",
  "event",
  "landing_page",
  "whatsapp",
  "referral",
  "import",
]);

export const landingTemplateEnum = pgEnum("landing_template", [
  "plotted_layout",
  "farm_land",
  "nri_investor",
]);

export const messageChannelEnum = pgEnum("message_channel", [
  "whatsapp",
  "instagram",
  "messenger",
]);

export const messageDirectionEnum = pgEnum("message_direction", [
  "inbound",
  "outbound",
  "internal_note",
]);

export const messageStatusEnum = pgEnum("message_status", [
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
]);

export const templateCategoryEnum = pgEnum("template_category", [
  "marketing",
  "utility",
  "authentication",
]);

export const conversationStatusEnum = pgEnum("conversation_status", [
  "open",
  "closed",
]);

export const messageKindEnum = pgEnum("message_kind", [
  "text",
  "template",
  "internal_note",
  "system",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "open",
  "completed",
  "cancelled",
]);

export const visitOutcomeEnum = pgEnum("visit_outcome", [
  "scheduled",
  "attended",
  "no_show",
  "rescheduled",
  "cancelled",
]);

export const automationRunStatusEnum = pgEnum("automation_run_status", [
  "success",
  "skipped",
  "failed",
]);

export const scheduledJobStatusEnum = pgEnum("scheduled_job_status", [
  "pending",
  "processing",
  "completed",
  "failed",
]);

export const integrationModeEnum = pgEnum("integration_mode", [
  "live",
  "simulated",
  "not_connected",
]);

export const capiStatusEnum = pgEnum("capi_status", [
  "simulated",
  "sent",
  "failed",
]);

export const consentStatusEnum = pgEnum("consent_status", [
  "granted",
  "legacy_unverified",
  "revoked",
]);

export const consentPurposeEnum = pgEnum("consent_purpose", [
  "enquiry_contact",
  "marketing_updates",
]);

export const integrationEventStatusEnum = pgEnum("integration_event_status", [
  "received",
  "processed",
  "duplicate",
  "failed",
]);
