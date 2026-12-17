import { getDb } from "../../db/client.js";
import { auditLogs } from "../../db/schema/index.js";

export type AuditAction =
  | "login"
  | "logout"
  | "lead_viewed"
  | "reveal"
  | "export"
  | "stage_change"
  | "assignment"
  | "role_change"
  | "setting_change"
  | "deletion_request"
  | "session_revoke"
  | "failed_login"
  | "security_alert"
  | "consent_revoked"
  | "deletion_requested"
  | "deletion_executed"
  | "data_request_approved"
  | "lead_merged"
  | "import"
  | "hold_created"
  | "hold_released"
  | "hold_extended"
  | "hold_expired"
  | "inventory_price_updated"
  | "project_rera_updated"
  | "booking_created"
  | "booking_cancelled"
  | "payment_recorded"
  | "payment_reversed"
  | "document_generated"
  | "campaign_created"
  | "campaign_updated"
  | "ad_spend_imported"
  | "ad_spend_sync_mock"
  | "landing_page_created"
  | "landing_page_updated"
  | "landing_page_published"
  | "landing_page_unpublished"
  | "public_landing_settings_updated"
  | "webhook_token_revealed"
  | "integration_event_replayed"
  | "integration_simulated"
  | "capi_mapping_updated"
  | "integration_events_purged"
  | "message_sent"
  | "conversation_closed"
  | "conversation_reopened"
  | "automation_rule_created"
  | "automation_rule_updated"
  | "automation_rule_deleted"
  | "sla_settings_updated"
  | "scheduler_tick_manual"
  | "site_visit_scheduled"
  | "site_visit_outcome_updated"
  | "site_visit_feedback_added"
  | "event_created"
  | "event_registration_created"
  | "event_checked_in";

export interface RecordAuditLogInput {
  orgId: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: AuditAction;
  targetType?: string | null;
  targetId?: string | null;
  reason?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    orgId: input.orgId,
    actorUserId: input.actorUserId ?? null,
    actorRole: input.actorRole ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    reason: input.reason ?? null,
    ipAddress: input.ipAddress ?? null,
    metadata: input.metadata ?? null,
  });
}
