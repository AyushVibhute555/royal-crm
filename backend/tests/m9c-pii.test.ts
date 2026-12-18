import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, getPool } from "../src/db/client.js";
import { resetTestDatabase } from "../src/db/test-db.js";
import {
  bookings,
  contacts,
  leads,
  messages,
  conversations,
  organizations,
  tasks,
  users,
} from "../src/db/schema/index.js";
import { containsPhoneOrEmail, isSafeReferenceNo, safeFreeTextReason } from "../src/modules/governance/pii.js";
import {
  cancelBookingBodySchema,
  createBookingBodySchema,
  recordPaymentBodySchema,
  reversePaymentBodySchema,
} from "../src/modules/bookings/schemas.js";
import { releaseHoldBodySchema } from "../src/modules/inventory/schemas.js";
import { bulkLeadsBodySchema, updateLeadBodySchema } from "../src/modules/leads/schemas.js";
import { anonymiseLead } from "../src/modules/security/service.js";

type ColumnClassification = {
  classification: "scrubbed_on_anonymise" | "prevented_by_input_validation" | "retained_safe_reference" | "exempt_non_lead_pii";
  reason: string;
};

/**
 * Exhaustive classification of EVERY text/varchar/json/jsonb/ARRAY column in public schema.
 * Any unclassified column causes the M9c PII-inventory test to fail immediately.
 */
const SCHEMA_PII_INVENTORY: Record<string, ColumnClassification> = {
  // Better Auth & internal staff accounts (non-lead PII / tokens)
  "accounts.access_token": { classification: "exempt_non_lead_pii", reason: "OAuth token for staff auth account, not lead PII" },
  "accounts.account_id": { classification: "exempt_non_lead_pii", reason: "Internal provider account id for staff auth" },
  "accounts.id": { classification: "exempt_non_lead_pii", reason: "Internal Better Auth account primary key" },
  "accounts.id_token": { classification: "exempt_non_lead_pii", reason: "OIDC id token for staff auth, not lead PII" },
  "accounts.password": { classification: "exempt_non_lead_pii", reason: "Hashed staff password, not lead PII" },
  "accounts.provider_id": { classification: "exempt_non_lead_pii", reason: "Auth provider enum identifier" },
  "accounts.refresh_token": { classification: "exempt_non_lead_pii", reason: "OAuth refresh token for staff auth" },
  "accounts.scope": { classification: "exempt_non_lead_pii", reason: "OAuth scope string for staff auth" },
  "accounts.user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "sessions.id": { classification: "exempt_non_lead_pii", reason: "Better Auth session ID" },
  "sessions.ip_address": { classification: "exempt_non_lead_pii", reason: "Staff session IP address" },
  "sessions.token": { classification: "exempt_non_lead_pii", reason: "Random Better Auth session token" },
  "sessions.user_agent": { classification: "exempt_non_lead_pii", reason: "Staff browser user agent" },
  "sessions.user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "users.email": { classification: "exempt_non_lead_pii", reason: "Internal CRM employee email" },
  "users.id": { classification: "exempt_non_lead_pii", reason: "Internal CRM employee ID" },
  "users.image": { classification: "exempt_non_lead_pii", reason: "Internal employee avatar URL" },
  "users.name": { classification: "exempt_non_lead_pii", reason: "Internal employee display name" },
  "users.phone": { classification: "exempt_non_lead_pii", reason: "Internal employee work phone" },
  "verifications.id": { classification: "exempt_non_lead_pii", reason: "Better Auth verification PK" },
  "verifications.identifier": { classification: "exempt_non_lead_pii", reason: "Auth verification challenge key" },
  "verifications.value": { classification: "exempt_non_lead_pii", reason: "Auth verification payload" },
  "rate_limits.id": { classification: "exempt_non_lead_pii", reason: "Rate limiter internal key" },
  "rate_limits.key": { classification: "exempt_non_lead_pii", reason: "Rate limiter bucket key" },
  "teams.city": { classification: "exempt_non_lead_pii", reason: "Company office city" },
  "teams.name": { classification: "exempt_non_lead_pii", reason: "Internal sales team name" },
  "organizations.brand_color": { classification: "exempt_non_lead_pii", reason: "Hex color code for workspace branding" },
  "organizations.name": { classification: "exempt_non_lead_pii", reason: "Developer company name" },
  "organizations.slug": { classification: "exempt_non_lead_pii", reason: "Organisation URL slug" },

  // Lead, contact & identity tables (scrubbed on anonymise)
  "contacts.city": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contacts.email": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contacts.full_name": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised Buyer' on anonymiseLead" },
  "contacts.locality": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contacts.primary_phone_e164": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.bsuid": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.ig_id": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.linkedin_lead_id": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.meta_lead_id": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.phone_e164": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.psid": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "contact_identities.wa_id": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.ad_set": { classification: "exempt_non_lead_pii", reason: "Ad set marketing identifier, not personal data" },
  "leads.fbclid": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.full_name": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised Buyer' on anonymiseLead" },
  "leads.gclid": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.interested_plot_ids": { classification: "retained_safe_reference", reason: "Plot UUID references only, no PII" },
  "leads.locality": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.lost_note": { classification: "scrubbed_on_anonymise", reason: "PII-validated on write & scrubbed to null on anonymiseLead" },
  "leads.lost_reason": { classification: "scrubbed_on_anonymise", reason: "PII-validated on write & scrubbed to null on anonymiseLead" },
  "leads.owner_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "leads.referrer": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.score_reasons": { classification: "scrubbed_on_anonymise", reason: "Cleared to [] on anonymiseLead" },
  "leads.tags": { classification: "scrubbed_on_anonymise", reason: "Cleared to [] on anonymiseLead" },
  "leads.utm_campaign": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.utm_content": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.utm_medium": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.utm_source": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "leads.utm_term": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "lead_events.actor_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "lead_events.event_type": { classification: "exempt_non_lead_pii", reason: "System event type enum string" },
  "lead_events.metadata": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "lead_events.summary": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Personal details removed' on anonymiseLead" },

  // Tasks, visits, feedback, events
  "tasks.assigned_to_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "tasks.created_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "tasks.description": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "tasks.task_type": { classification: "exempt_non_lead_pii", reason: "Task category identifier" },
  "tasks.title": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Personal details removed' on anonymiseLead" },
  "site_visits.assigned_to_id": { classification: "exempt_non_lead_pii", reason: "Internal staff advisor FK" },
  "site_visits.group_trip_id": { classification: "exempt_non_lead_pii", reason: "Shared vehicle batch tag, non-personal" },
  "site_visits.pickup_point": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "site_visits.slot_label": { classification: "exempt_non_lead_pii", reason: "Standard visit slot window label" },
  "site_visits.vehicle_notes": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "visit_feedback.interest_level": { classification: "exempt_non_lead_pii", reason: "Fixed low/medium/high enum" },
  "visit_feedback.notes": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "visit_feedback.submitted_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff advisor FK" },
  "event_registrations.attendee_name": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised Attendee' on anonymiseLead" },
  "event_registrations.phone_e164": { classification: "scrubbed_on_anonymise", reason: "Replaced with '0000000000' on anonymiseLead" },
  "event_registrations.qr_token": { classification: "retained_safe_reference", reason: "Opaque pass token RIR-EVT-..., contains no PII" },
  "events.city": { classification: "exempt_non_lead_pii", reason: "Public event city" },
  "events.title": { classification: "exempt_non_lead_pii", reason: "Public event marketing title" },
  "events.venue": { classification: "exempt_non_lead_pii", reason: "Public event venue name" },

  // Conversations & messaging
  "conversation_reads.user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "conversations.assigned_to_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "conversations.last_message_preview": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "message_templates.body": { classification: "exempt_non_lead_pii", reason: "Reusable org-level WhatsApp template text" },
  "message_templates.name": { classification: "exempt_non_lead_pii", reason: "Template identifier name" },
  "message_templates.provider_template_name": { classification: "exempt_non_lead_pii", reason: "Meta template slug" },
  "message_templates.variables": { classification: "exempt_non_lead_pii", reason: "Template placeholder variable keys" },
  "messages.body": { classification: "scrubbed_on_anonymise", reason: "Replaced with '[Personal content removed]' on anonymiseLead" },
  "messages.client_message_id": { classification: "exempt_non_lead_pii", reason: "UUID idempotency key" },
  "messages.error_code": { classification: "exempt_non_lead_pii", reason: "Provider numeric error code" },
  "messages.error_message": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "messages.media_type": { classification: "exempt_non_lead_pii", reason: "MIME/attachment type label" },
  "messages.media_url": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "messages.metadata": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "messages.provider_message_id": { classification: "exempt_non_lead_pii", reason: "External delivery wamid identifier" },
  "messages.rendered_variables": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "messages.sender_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "saved_replies.body": { classification: "exempt_non_lead_pii", reason: "Staff canned reply snippet" },
  "saved_replies.owner_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "saved_replies.title": { classification: "exempt_non_lead_pii", reason: "Canned reply title" },

  // Inventory, bookings, payments (financial & workflow PII controls)
  "inventory_holds.asset_type": { classification: "exempt_non_lead_pii", reason: "Enum plot/parcel" },
  "inventory_holds.held_by_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "inventory_holds.release_reason": { classification: "scrubbed_on_anonymise", reason: "PII-validated on write & set to 'Anonymisation' on active hold release" },
  "layouts.name": { classification: "exempt_non_lead_pii", reason: "Project layout phase name" },
  "layouts.svg_metadata": { classification: "exempt_non_lead_pii", reason: "Geometry metadata for SVG plot board" },
  "parcels.display_unit": { classification: "exempt_non_lead_pii", reason: "Area display unit enum" },
  "parcels.held_by_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "parcels.parcel_code": { classification: "exempt_non_lead_pii", reason: "Inventory parcel code" },
  "parcels.road_access": { classification: "exempt_non_lead_pii", reason: "Physical road width description" },
  "parcels.survey_number": { classification: "exempt_non_lead_pii", reason: "Land survey reference" },
  "parcels.water_source": { classification: "exempt_non_lead_pii", reason: "Farm parcel water metadata" },
  "plots.dimensions_label": { classification: "exempt_non_lead_pii", reason: "Physical plot dimensions (e.g. 30x40)" },
  "plots.facing": { classification: "exempt_non_lead_pii", reason: "Compass facing" },
  "plots.held_by_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "plots.plot_number": { classification: "exempt_non_lead_pii", reason: "Plot lot number" },
  "projects.brochure_url": { classification: "exempt_non_lead_pii", reason: "Project marketing brochure reference" },
  "projects.city": { classification: "exempt_non_lead_pii", reason: "Project location city" },
  "projects.description": { classification: "exempt_non_lead_pii", reason: "Project marketing copy" },
  "projects.locality": { classification: "exempt_non_lead_pii", reason: "Project micro-market" },
  "projects.name": { classification: "exempt_non_lead_pii", reason: "Real estate project name" },
  "projects.rera_declaration": { classification: "exempt_non_lead_pii", reason: "Company RERA exemption declaration" },
  "projects.rera_number": { classification: "exempt_non_lead_pii", reason: "Karnataka RERA registration number" },
  "projects.slug": { classification: "exempt_non_lead_pii", reason: "Project URL slug" },
  "booking_installments.milestone_name": { classification: "exempt_non_lead_pii", reason: "Immutable milestone label (Token, Registration, etc.)" },
  "bookings.asset_type": { classification: "exempt_non_lead_pii", reason: "Enum plot/parcel" },
  "bookings.booked_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "bookings.booking_number": { classification: "retained_safe_reference", reason: "Non-personal booking reference retained for financial ledger integrity" },
  "bookings.cancel_reason": { classification: "scrubbed_on_anonymise", reason: "PII-validated on write & scrubbed to null on anonymiseLead" },
  "bookings.cancelled_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "bookings.company_name_snapshot": { classification: "exempt_non_lead_pii", reason: "Developer company snapshot" },
  "bookings.discount_reason": { classification: "scrubbed_on_anonymise", reason: "PII-validated on write & scrubbed to null on anonymiseLead" },
  "bookings.idempotency_hash": { classification: "exempt_non_lead_pii", reason: "SHA-256 request body digest" },
  "bookings.idempotency_key": { classification: "exempt_non_lead_pii", reason: "Client idempotency header" },
  "bookings.rera_line_snapshot": { classification: "exempt_non_lead_pii", reason: "Immutable project RERA disclosure" },
  "bookings.schedule_template": { classification: "exempt_non_lead_pii", reason: "Schedule preset key" },
  "bookings.terms_clauses_snapshot": { classification: "exempt_non_lead_pii", reason: "Booking standard terms template snapshot" },
  "bookings.terms_hash_snapshot": { classification: "exempt_non_lead_pii", reason: "Terms digest" },
  "bookings.terms_notice_snapshot": { classification: "exempt_non_lead_pii", reason: "Booking terms disclaimer" },
  "bookings.terms_version_snapshot": { classification: "exempt_non_lead_pii", reason: "Terms template version" },
  "payments.reason": { classification: "prevented_by_input_validation", reason: "Append-only financial ledger; safeFreeTextReason blocks phones/emails before insert" },
  "payments.recorded_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "payments.reference_no": { classification: "prevented_by_input_validation", reason: "Append-only financial ledger; safe character set + phone/email rejection enforced before insert" },
  "documents.document_number": { classification: "retained_safe_reference", reason: "Sequential non-PII document reference" },
  "documents.generated_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "documents.metadata_json": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "documents.title": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised document' on anonymiseLead" },

  // Campaigns, landing pages, webhooks, CAPI, automations, governance
  "campaigns.external_campaign_id": { classification: "exempt_non_lead_pii", reason: "Ad platform campaign ID" },
  "campaigns.name": { classification: "exempt_non_lead_pii", reason: "Marketing campaign name" },
  "campaigns.objective": { classification: "exempt_non_lead_pii", reason: "Campaign objective text" },
  "campaigns.status": { classification: "exempt_non_lead_pii", reason: "Campaign lifecycle status" },
  "campaigns.target_localities": { classification: "exempt_non_lead_pii", reason: "Geographic target localities" },
  "campaigns.utm_key": { classification: "exempt_non_lead_pii", reason: "Campaign UTM key" },
  "creatives.external_ad_id": { classification: "exempt_non_lead_pii", reason: "Ad platform creative ID" },
  "creatives.format": { classification: "exempt_non_lead_pii", reason: "Creative format" },
  "creatives.headline": { classification: "exempt_non_lead_pii", reason: "Ad copy headline" },
  "creatives.name": { classification: "exempt_non_lead_pii", reason: "Ad creative internal name" },
  "ad_spend_daily.note_label": { classification: "exempt_non_lead_pii", reason: "Simulated/CSV ad spend batch tag" },
  "ad_spend_daily.source": { classification: "exempt_non_lead_pii", reason: "Spend ingestion source label" },
  "landing_pages.content_json": { classification: "exempt_non_lead_pii", reason: "Published marketing landing page blocks" },
  "landing_pages.published_content_json": { classification: "exempt_non_lead_pii", reason: "Published landing page snapshot" },
  "landing_pages.published_title": { classification: "exempt_non_lead_pii", reason: "Public landing page title" },
  "landing_pages.slug": { classification: "exempt_non_lead_pii", reason: "Public landing page slug" },
  "landing_pages.title": { classification: "exempt_non_lead_pii", reason: "Draft landing page title" },
  "public_submission_rate_limits.phone_hmac": { classification: "exempt_non_lead_pii", reason: "One-way HMAC-SHA256 rate-limit key, irreversible" },
  "capi_events.event_id": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "capi_events.event_name": { classification: "exempt_non_lead_pii", reason: "Meta standard event name (Purchase, etc.)" },
  "capi_events.payload": { classification: "scrubbed_on_anonymise", reason: "Hashed customer payload cleared to {} on anonymiseLead" },
  "capi_events.stage": { classification: "exempt_non_lead_pii", reason: "CRM stage trigger label" },
  "consent_records.channel": { classification: "exempt_non_lead_pii", reason: "Channel identifier" },
  "consent_records.ip_address": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "consent_records.ip_hmac": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "consent_records.notice_hash": { classification: "retained_safe_reference", reason: "SHA-256 digest of legal notice text, non-PII" },
  "consent_records.notice_text": { classification: "scrubbed_on_anonymise", reason: "Replaced with archived placeholder on anonymiseLead" },
  "consent_records.notice_version": { classification: "retained_safe_reference", reason: "Notice version tag retained for compliance" },
  "consent_records.page_slug": { classification: "exempt_non_lead_pii", reason: "Public landing page slug" },
  "consent_records.source": { classification: "exempt_non_lead_pii", reason: "Consent capture source label" },
  "consent_records.user_agent": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "integration_events.error": { classification: "scrubbed_on_anonymise", reason: "Scrubbed to null on anonymiseLead" },
  "integration_events.event_key": { classification: "retained_safe_reference", reason: "External idempotency event key" },
  "integration_events.payload": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "integration_events.provider": { classification: "exempt_non_lead_pii", reason: "Provider enum identifier" },
  "integration_status.config_summary": { classification: "exempt_non_lead_pii", reason: "Non-secret integration config summary" },
  "integration_status.display_name": { classification: "exempt_non_lead_pii", reason: "Integration UI name" },
  "integration_status.last_error": { classification: "exempt_non_lead_pii", reason: "Sanitised provider connectivity message" },
  "integration_status.provider": { classification: "exempt_non_lead_pii", reason: "Provider slug" },
  "simulated_meta_leads.ad_ext_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture external ad ID" },
  "simulated_meta_leads.adset_ext_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture external adset ID" },
  "simulated_meta_leads.budget_text": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture synthetic budget" },
  "simulated_meta_leads.campaign_ext_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture external campaign ID" },
  "simulated_meta_leads.city": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture synthetic city" },
  "simulated_meta_leads.email": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture synthetic email" },
  "simulated_meta_leads.field_data": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture payload" },
  "simulated_meta_leads.form_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture form ID" },
  "simulated_meta_leads.form_name": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture form title" },
  "simulated_meta_leads.full_name": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture synthetic name" },
  "simulated_meta_leads.leadgen_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture leadgen ID" },
  "simulated_meta_leads.locality": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture locality" },
  "simulated_meta_leads.page_id": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture page ID" },
  "simulated_meta_leads.phone": { classification: "exempt_non_lead_pii", reason: "Demo simulator fixture synthetic phone" },
  "automation_rules.actions": { classification: "exempt_non_lead_pii", reason: "JSON workflow rule configuration" },
  "automation_rules.conditions": { classification: "exempt_non_lead_pii", reason: "JSON rule match conditions" },
  "automation_rules.description": { classification: "exempt_non_lead_pii", reason: "Automation rule description" },
  "automation_rules.name": { classification: "exempt_non_lead_pii", reason: "Automation rule name" },
  "automation_rules.trigger": { classification: "exempt_non_lead_pii", reason: "Automation trigger name" },
  "automation_runs.decisions": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} for anonymised lead on anonymiseLead" },
  "automation_runs.inputs": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} for anonymised lead on anonymiseLead" },
  "automation_runs.outcome": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Personal details removed' on anonymiseLead" },
  "scheduled_jobs.idempotency_key": { classification: "exempt_non_lead_pii", reason: "Job deduplication key" },
  "scheduled_jobs.job_type": { classification: "exempt_non_lead_pii", reason: "Scheduled worker job type" },
  "scheduled_jobs.last_error": { classification: "exempt_non_lead_pii", reason: "Sanitised worker error string" },
  "scheduled_jobs.payload": { classification: "exempt_non_lead_pii", reason: "Job IDs/parameters, no raw buyer PII" },
  "notifications.body": { classification: "scrubbed_on_anonymise", reason: "Scrubbed on anonymiseLead" },
  "notifications.link_url": { classification: "scrubbed_on_anonymise", reason: "Scrubbed on anonymiseLead" },
  "notifications.title": { classification: "scrubbed_on_anonymise", reason: "Scrubbed on anonymiseLead" },
  "notifications.type": { classification: "exempt_non_lead_pii", reason: "Notification enum type" },
  "notifications.user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff recipient FK" },
  "saved_views.columns_json": { classification: "exempt_non_lead_pii", reason: "Table column visibility list" },
  "saved_views.entity_type": { classification: "exempt_non_lead_pii", reason: "View entity scope" },
  "saved_views.filters_json": { classification: "scrubbed_on_anonymise", reason: "Cleared to {} on anonymiseLead" },
  "saved_views.name": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised View' on anonymiseLead" },
  "saved_views.sort_json": { classification: "exempt_non_lead_pii", reason: "Sort field & direction" },
  "saved_views.user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff creator FK" },
  "settings.key": { classification: "exempt_non_lead_pii", reason: "Org settings key name" },
  "settings.updated_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff user FK" },
  "settings.value": { classification: "exempt_non_lead_pii", reason: "Organisation configuration JSON" },
  "data_requests.approved_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff approver FK" },
  "data_requests.created_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff creator FK" },
  "data_requests.executed_by_id": { classification: "exempt_non_lead_pii", reason: "Internal staff executor FK" },
  "data_requests.reason": { classification: "prevented_by_input_validation", reason: "Staff compliance request reason, protected against raw PII" },
  "data_requests.request_type": { classification: "exempt_non_lead_pii", reason: "DSR enum access/deletion" },
  "data_requests.status": { classification: "exempt_non_lead_pii", reason: "DSR workflow status" },
  "data_requests.subject_name": { classification: "scrubbed_on_anonymise", reason: "Replaced with 'Anonymised Subject' on anonymiseLead" },
  "data_requests.subject_reference": { classification: "retained_safe_reference", reason: "Lead UUID or redacted compliance reference" },
  "audit_logs.action": { classification: "exempt_non_lead_pii", reason: "Append-only system action identifier" },
  "audit_logs.actor_role": { classification: "exempt_non_lead_pii", reason: "Staff role identifier" },
  "audit_logs.actor_user_id": { classification: "exempt_non_lead_pii", reason: "Internal staff actor FK" },
  "audit_logs.ip_address": { classification: "exempt_non_lead_pii", reason: "Staff request IP on append-only audit log" },
  "audit_logs.metadata": { classification: "prevented_by_input_validation", reason: "Append-only audit log; callers store IDs/counts only, never raw buyer PII" },
  "audit_logs.reason": { classification: "prevented_by_input_validation", reason: "Append-only audit log; reason inputs reject phones & emails" },
  "audit_logs.target_id": { classification: "retained_safe_reference", reason: "Target record UUID on append-only audit log" },
  "audit_logs.target_type": { classification: "exempt_non_lead_pii", reason: "Target entity type name" },
};

/**
 * Only columns listed here with an explicit written reason may retain a planted
 * canary string after anonymiseLead() finishes.
 */
const POST_ANONYMISATION_CANARY_ALLOWLIST: Record<string, string> = {
  "bookings.booking_number": "Immutable non-personal sequential financial booking reference (never overwritten on anonymisation).",
};

describe("M9c PII inventory, universal canary scan & free-text input hardening", () => {
  beforeAll(async () => {
    await resetTestDatabase({ logBanner: false });
  });

  afterAll(async () => {
    await resetTestDatabase({ logBanner: false });
  });
  it("classifies every single text/JSON/array column in information_schema and leaves zero unclassified columns", async () => {
    const pool = getPool();
    const columns = await pool.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND data_type IN ('text','character varying','json','jsonb','ARRAY')
       ORDER BY table_name, column_name`,
    );

    expect(columns.rows.length).toBeGreaterThan(100);
    for (const row of columns.rows as Array<{ table_name: string; column_name: string }>) {
      const key = `${row.table_name}.${row.column_name}`;
      const entry = SCHEMA_PII_INVENTORY[key];
      expect(entry, `Missing PII classification for column: ${key}`).toBeDefined();
      expect(entry!.reason.trim().length, `Empty reason for column: ${key}`).toBeGreaterThan(5);
    }
  });

  it("plants canary across buyer & workflow tables, anonymises lead, and scans EVERY text/JSON column across EVERY table", async () => {
    const pool = getPool();
    const db = getDb();
    const columns = await pool.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND data_type IN ('text','character varying','json','jsonb','ARRAY')
       ORDER BY table_name, column_name`,
    );

    const [org] = await db.select({ id: organizations.id }).from(organizations).limit(1);
    const [owner] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.orgId, org!.id), eq(users.role, "owner_admin"), eq(users.isActive, true)))
      .limit(1);
    const [bookingRow] = await db
      .select({ id: bookings.id, leadId: bookings.leadId })
      .from(bookings)
      .where(eq(bookings.orgId, org!.id))
      .limit(1);
    expect(org && owner && bookingRow).toBeTruthy();

    const [lead] = await db
      .select({ id: leads.id, contactId: leads.contactId })
      .from(leads)
      .where(eq(leads.id, bookingRow!.leadId))
      .limit(1);
    expect(lead).toBeTruthy();

    const canary = `M9C-CANARY-${Date.now()}`;
    await db
      .update(contacts)
      .set({ fullName: canary, email: `${canary}@example.invalid`, primaryPhoneE164: "+919999999999" })
      .where(eq(contacts.id, lead!.contactId));
    await db
      .update(leads)
      .set({ fullName: canary, lostNote: `Note ${canary}`, locality: canary })
      .where(eq(leads.id, lead!.id));
    await db
      .update(bookings)
      .set({ discountReason: `Discount ${canary}`, cancelReason: `Cancel ${canary}` })
      .where(eq(bookings.id, bookingRow!.id));
    await db.insert(tasks).values({
      orgId: org!.id,
      leadId: lead!.id,
      createdById: owner!.id,
      title: `Task ${canary}`,
      description: `Detail ${canary}`,
      taskType: "call",
      dueAt: new Date(Date.now() + 86_400_000),
      status: "open",
    });
    const [conv] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.leadId, lead!.id))
      .limit(1);
    if (conv) {
      await db.insert(messages).values({
        orgId: org!.id,
        conversationId: conv.id,
        direction: "inbound",
        kind: "text",
        body: `Message ${canary}`,
        status: "delivered",
      });
    }

    await anonymiseLead(
      { id: owner!.id, orgId: org!.id, role: "owner_admin", isActive: true },
      lead!.id,
      { reason: "Universal canary anonymisation check", confirmation: "ANONYMISE" },
    );

    for (const row of columns.rows as Array<{ table_name: string; column_name: string }>) {
      const key = `${row.table_name}.${row.column_name}`;
      const result = await pool.query(
        `SELECT count(*)::int AS count FROM "${row.table_name}"
         WHERE CAST("${row.column_name}" AS text) LIKE $1`,
        [`%${canary}%`],
      );
      const count = Number(result.rows[0].count);
      if (POST_ANONYMISATION_CANARY_ALLOWLIST[key]) {
        expect(POST_ANONYMISATION_CANARY_ALLOWLIST[key].length).toBeGreaterThan(5);
      } else {
        expect(count, `Planted canary survived anonymisation in ${key}`).toBe(0);
      }
    }
  });

  it("rejects phone numbers, emails, and unsafe characters in financial & workflow free-text reason/reference fields", () => {
    expect(containsPhoneOrEmail("Call buyer on 9845012345")).toBe(true);
    expect(containsPhoneOrEmail("Reach out at +91 98450 12345")).toBe(true);
    expect(containsPhoneOrEmail("Send receipt to buyer.name@example.com")).toBe(true);
    expect(containsPhoneOrEmail("Standard management concession approved")).toBe(false);
    expect(safeFreeTextReason("Duplicate payment entry correction")).toBe(true);
    expect(safeFreeTextReason("Buyer phone 9845012345 requested refund")).toBe(false);

    expect(isSafeReferenceNo("UTR-2026/0042_HDFC")).toBe(true);
    expect(isSafeReferenceNo("9845012345")).toBe(false);
    expect(isSafeReferenceNo("ref with spaces")).toBe(false);
    expect(isSafeReferenceNo("buyer@upi")).toBe(false);

    expect(
      recordPaymentBodySchema.safeParse({
        amountInr: 100_000,
        paymentMode: "neft_rtgs",
        referenceNo: "UTR-2026-0041",
      }).success,
    ).toBe(true);
    expect(
      recordPaymentBodySchema.safeParse({
        amountInr: 100_000,
        paymentMode: "neft_rtgs",
        referenceNo: "9845012345",
      }).success,
    ).toBe(false);
    expect(
      recordPaymentBodySchema.safeParse({
        amountInr: 100_000,
        paymentMode: "neft_rtgs",
        referenceNo: "bad ref!",
      }).success,
    ).toBe(false);

    expect(
      createBookingBodySchema.safeParse({
        assetType: "plot",
        assetId: "00000000-0000-4000-8000-000000000001",
        leadId: "00000000-0000-4000-8000-000000000002",
        discountInr: 10000,
        discountReason: "Email discount@example.com approved",
      }).success,
    ).toBe(false);

    expect(reversePaymentBodySchema.safeParse({ reason: "Call +91 98450 12345" }).success).toBe(false);
    expect(cancelBookingBodySchema.safeParse({ reason: "Email test@domain.in" }).success).toBe(false);
    expect(releaseHoldBodySchema.safeParse({ reason: "9845012345" }).success).toBe(false);
    expect(
      updateLeadBodySchema.safeParse({ stage: "lost", lostReason: "budget_mismatch", lostNote: "Reach at +919845012345" }).success,
    ).toBe(false);
    expect(
      bulkLeadsBodySchema.safeParse({
        leadIds: ["00000000-0000-4000-8000-000000000002"],
        action: "change_stage",
        stage: "lost",
        lostReason: "other",
        lostNote: "Email test@example.com",
      }).success,
    ).toBe(false);
  });
});
