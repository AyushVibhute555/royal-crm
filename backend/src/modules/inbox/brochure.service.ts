import { and, eq, ilike } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "../../db/client.js";
import { leads, messageTemplates, projects } from "../../db/schema/index.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { ensureLeadConversationRepo } from "./repository.js";
import { InboxRuleError } from "./rules.js";
import { sendTemplateMessageService } from "./send.service.js";
import type { shareBrochureBodySchema } from "./schemas.js";

/**
 * Ensures a WhatsApp conversation exists for the target lead and sends the
 * approved Brochure & Layout Share template through `sendTemplateMessageService`,
 * preserving RERA guards, consent checks, allowlist safety, and audit logging.
 */
export async function shareBrochureOnWhatsappService(
  user: AuthUserContext,
  body: z.infer<typeof shareBrochureBodySchema>,
  ipAddress: string | null,
) {
  if (!user.orgId) {
    throw new AuthorizationError("No active organization membership", 403);
  }
  if (user.role === "marketing") {
    throw new AuthorizationError(
      "Marketing role cannot dispatch WhatsApp brochures.",
      403,
    );
  }

  const orgId = user.orgId;
  const db = getDb();

  const [leadRow] = await db
    .select({
      id: leads.id,
      fullName: leads.fullName,
      ownerId: leads.ownerId,
      projectId: leads.projectId,
      preferredLanguage: leads.preferredLanguage,
    })
    .from(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.id, body.leadId)))
    .limit(1);

  if (!leadRow) {
    throw new InboxRuleError("NOT_FOUND", "Lead not found", 404);
  }
  if (user.role === "agent" && leadRow.ownerId !== user.id) {
    throw new InboxRuleError("NOT_FOUND", "Lead not found", 404);
  }

  const targetProjectId = body.projectId ?? leadRow.projectId ?? undefined;
  const [projectRow] = targetProjectId
    ? await db
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(and(eq(projects.orgId, orgId), eq(projects.id, targetProjectId)))
        .limit(1)
    : [];

  if (body.projectId && !projectRow) {
    throw new InboxRuleError("NOT_FOUND", "Project not found", 404);
  }

  const targetLang: "en" | "kn" =
    body.language ?? (leadRow.preferredLanguage === "kn" ? "kn" : "en");

  let [tpl] = await db
    .select()
    .from(messageTemplates)
    .where(
      and(
        eq(messageTemplates.orgId, orgId),
        eq(messageTemplates.language, targetLang),
        ilike(messageTemplates.name, "%brochure%"),
      ),
    )
    .limit(1);

  if (!tpl && targetLang !== "en") {
    [tpl] = await db
      .select()
      .from(messageTemplates)
      .where(
        and(
          eq(messageTemplates.orgId, orgId),
          eq(messageTemplates.language, "en"),
          ilike(messageTemplates.name, "%brochure%"),
        ),
      )
      .limit(1);
  }

  if (!tpl) {
    throw new InboxRuleError(
      "TEMPLATE_NOT_FOUND",
      "Brochure template is not configured in Inbox templates.",
      404,
    );
  }

  const conversationId = await ensureLeadConversationRepo(orgId, leadRow.id);
  if (!conversationId) {
    throw new InboxRuleError("NOT_FOUND", "Conversation could not be initialized", 404);
  }

  const baseProjectName = projectRow?.name ?? "Royal Infra Realty Layout";
  const projectLabel = body.plotLabel
    ? `${baseProjectName} (${body.plotLabel})`
    : baseProjectName;

  const result = await sendTemplateMessageService(
    user,
    conversationId,
    {
      templateId: tpl.id,
      projectId: targetProjectId,
      variables: {
        lead_name: leadRow.fullName,
        project_name: projectLabel,
      },
      clientMessageId: body.clientMessageId,
    },
    ipAddress,
  );

  return {
    ...result,
    conversationId,
  };
}
