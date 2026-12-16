import { and, asc, eq, isNull, or } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { messageTemplates, savedReplies } from "../../db/schema/index.js";

export async function listMessageTemplatesRepo(orgId: string) {
  const db = getDb();
  return db
    .select()
    .from(messageTemplates)
    .where(eq(messageTemplates.orgId, orgId))
    .orderBy(asc(messageTemplates.category), asc(messageTemplates.language), asc(messageTemplates.name));
}

export async function findMessageTemplateByIdRepo(
  orgId: string,
  templateId: string,
) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(messageTemplates)
    .where(
      and(
        eq(messageTemplates.orgId, orgId),
        eq(messageTemplates.id, templateId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function createMessageTemplateRepo(params: {
  orgId: string;
  name: string;
  category: "marketing" | "utility" | "authentication";
  language: "en" | "kn" | "hi";
  body: string;
  variables: string[];
  isReraRequired: boolean;
  needsNativeReview: boolean;
  providerTemplateName: string | null;
}) {
  const db = getDb();
  const [created] = await db
    .insert(messageTemplates)
    .values({
      orgId: params.orgId,
      name: params.name,
      category: params.category,
      language: params.language,
      body: params.body,
      variables: params.variables,
      isReraRequired: params.isReraRequired,
      needsNativeReview: params.needsNativeReview,
      providerTemplateName: params.providerTemplateName,
    })
    .returning();
  return created!;
}

export async function updateMessageTemplateRepo(
  orgId: string,
  templateId: string,
  patch: Partial<{
    name: string;
    category: "marketing" | "utility" | "authentication";
    language: "en" | "kn" | "hi";
    body: string;
    variables: string[];
    isReraRequired: boolean;
    needsNativeReview: boolean;
    providerTemplateName: string | null;
  }>,
) {
  const db = getDb();
  const [updated] = await db
    .update(messageTemplates)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      and(
        eq(messageTemplates.orgId, orgId),
        eq(messageTemplates.id, templateId),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function deleteMessageTemplateRepo(
  orgId: string,
  templateId: string,
) {
  const db = getDb();
  const [deleted] = await db
    .delete(messageTemplates)
    .where(
      and(
        eq(messageTemplates.orgId, orgId),
        eq(messageTemplates.id, templateId),
      ),
    )
    .returning({ id: messageTemplates.id });
  return Boolean(deleted);
}

export async function listSavedRepliesRepo(orgId: string, userId: string) {
  const db = getDb();
  return db
    .select()
    .from(savedReplies)
    .where(
      and(
        eq(savedReplies.orgId, orgId),
        or(
          isNull(savedReplies.ownerUserId),
          eq(savedReplies.ownerUserId, userId),
        ),
      ),
    )
    .orderBy(asc(savedReplies.ownerUserId), asc(savedReplies.title));
}

export async function findSavedReplyByIdRepo(orgId: string, replyId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(savedReplies)
    .where(and(eq(savedReplies.orgId, orgId), eq(savedReplies.id, replyId)))
    .limit(1);
  return row ?? null;
}

export async function createSavedReplyRepo(params: {
  orgId: string;
  ownerUserId: string | null;
  title: string;
  body: string;
}) {
  const db = getDb();
  const [created] = await db
    .insert(savedReplies)
    .values({
      orgId: params.orgId,
      ownerUserId: params.ownerUserId,
      title: params.title,
      body: params.body,
    })
    .returning();
  return created!;
}

export async function updateSavedReplyRepo(
  orgId: string,
  replyId: string,
  patch: { title?: string; body?: string },
) {
  const db = getDb();
  const [updated] = await db
    .update(savedReplies)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(savedReplies.orgId, orgId), eq(savedReplies.id, replyId)))
    .returning();
  return updated ?? null;
}

export async function deleteSavedReplyRepo(orgId: string, replyId: string) {
  const db = getDb();
  const [deleted] = await db
    .delete(savedReplies)
    .where(and(eq(savedReplies.orgId, orgId), eq(savedReplies.id, replyId)))
    .returning({ id: savedReplies.id });
  return Boolean(deleted);
}
