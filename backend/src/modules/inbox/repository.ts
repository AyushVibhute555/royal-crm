import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb } from "../../db/client.js";
import {
  campaigns,
  consentRecords,
  contactIdentities,
  contacts,
  conversationReads,
  conversations,
  inventoryHolds,
  leadEvents,
  leads,
  messages,
  messageTemplates,
  notifications,
  parcels,
  plots,
  projects,
  tasks,
  users,
} from "../../db/schema/index.js";

export function encodeCursor(ts: Date, id: string): string {
  return Buffer.from(`${ts.toISOString()}|${id}`, "utf8").toString("base64url");
}

export function decodeCursor(
  cursor: string | undefined,
): { ts: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const sep = decoded.indexOf("|");
    if (sep <= 0) return null;
    const tsStr = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    const ts = new Date(tsStr);
    if (Number.isNaN(ts.getTime()) || !id) return null;
    return { ts, id };
  } catch {
    return null;
  }
}

export async function countUnreadInboxForUserRepo(
  orgId: string,
  userId: string,
  ownerOnlyUserId: string | null,
): Promise<{ unreadConversations: number; unreadMessages: number }> {
  const db = getDb();
  const ownerClause = ownerOnlyUserId
    ? sql`AND l.owner_id = ${ownerOnlyUserId}`
    : sql``;

  const res = await db.execute<{
    unread_conversations: string;
    unread_messages: string;
  }>(sql`
    SELECT
      COUNT(DISTINCT m.conversation_id)::text AS unread_conversations,
      COUNT(m.id)::text AS unread_messages
    FROM messages m
    INNER JOIN conversations c ON c.id = m.conversation_id
    LEFT JOIN leads l ON l.id = c.lead_id
    LEFT JOIN conversation_reads cr
      ON cr.conversation_id = c.id AND cr.user_id = ${userId}
    WHERE c.org_id = ${orgId}
      ${ownerClause}
      AND m.direction = 'inbound'
      AND m.created_at > COALESCE(cr.last_read_at, '1970-01-01T00:00:00Z'::timestamptz)
  `);

  const row = res.rows[0];
  return {
    unreadConversations: Number(row?.unread_conversations ?? 0),
    unreadMessages: Number(row?.unread_messages ?? 0),
  };
}

export interface ListConversationsRepoParams {
  orgId: string;
  userId: string;
  ownerOnlyUserId: string | null;
  scope: "all" | "unassigned" | "mine" | "needs_reply" | "unread";
  channel?: "whatsapp" | "instagram" | "messenger";
  status?: "open" | "closed";
  q?: string;
  cursor?: string;
  limit: number;
}

export async function listConversationsRepo(
  params: ListConversationsRepoParams,
) {
  const db = getDb();
  const conditions: SQL[] = [eq(conversations.orgId, params.orgId)];

  if (params.ownerOnlyUserId) {
    conditions.push(eq(leads.ownerId, params.ownerOnlyUserId));
  }
  if (params.channel) {
    conditions.push(eq(conversations.channel, params.channel));
  }
  if (params.status) {
    conditions.push(eq(conversations.status, params.status));
  }
  if (params.scope === "unassigned") {
    conditions.push(isNull(conversations.assignedToId));
  } else if (params.scope === "mine") {
    conditions.push(eq(conversations.assignedToId, params.userId));
  } else if (params.scope === "needs_reply") {
    conditions.push(eq(conversations.status, "open"));
    conditions.push(
      sql`(
        SELECT m.direction
        FROM messages m
        WHERE m.conversation_id = ${conversations.id}
          AND m.direction IN ('inbound', 'outbound')
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
      ) = 'inbound'`,
    );
  } else if (params.scope === "unread") {
    conditions.push(
      sql`EXISTS (
        SELECT 1
        FROM messages m
        LEFT JOIN conversation_reads cr
          ON cr.conversation_id = ${conversations.id} AND cr.user_id = ${params.userId}
        WHERE m.conversation_id = ${conversations.id}
          AND m.direction = 'inbound'
          AND m.created_at > COALESCE(cr.last_read_at, '1970-01-01T00:00:00Z'::timestamptz)
      )`,
    );
  }

  if (params.q && params.q.trim()) {
    const pattern = `%${params.q.trim()}%`;
    conditions.push(
      or(
        sql`${contacts.fullName} ILIKE ${pattern}`,
        sql`${leads.fullName} ILIKE ${pattern}`,
        sql`${conversations.lastMessagePreview} ILIKE ${pattern}`,
        sql`${contacts.locality} ILIKE ${pattern}`,
      )!,
    );
  }

  const parsedCursor = decodeCursor(params.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(conversations.lastMessageAt, parsedCursor.ts),
        and(
          eq(conversations.lastMessageAt, parsedCursor.ts),
          lt(conversations.id, parsedCursor.id),
        ),
      )!,
    );
  }

  const unreadSubquery = sql<number>`(
    SELECT COUNT(*)::int
    FROM messages m
    LEFT JOIN conversation_reads cr
      ON cr.conversation_id = ${conversations.id} AND cr.user_id = ${params.userId}
    WHERE m.conversation_id = ${conversations.id}
      AND m.direction = 'inbound'
      AND m.created_at > COALESCE(cr.last_read_at, '1970-01-01T00:00:00Z'::timestamptz)
  )`;

  const lastDirSubquery = sql<"inbound" | "outbound" | "internal_note" | null>`(
    SELECT m.direction
    FROM messages m
    WHERE m.conversation_id = ${conversations.id}
      AND m.direction IN ('inbound', 'outbound')
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 1
  )`;

  const rows = await db
    .select({
      conv: conversations,
      contact: contacts,
      lead: leads,
      assigneeName: users.name,
      unreadMessagesCount: unreadSubquery,
      lastMessageDirection: lastDirSubquery,
    })
    .from(conversations)
    .innerJoin(contacts, eq(conversations.contactId, contacts.id))
    .leftJoin(leads, eq(conversations.leadId, leads.id))
    .leftJoin(users, eq(conversations.assignedToId, users.id))
    .where(and(...conditions))
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.id))
    .limit(params.limit + 1);

  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeCursor(lastRow.conv.lastMessageAt, lastRow.conv.id)
      : null;

  return { rows: pageRows, hasMore, nextCursor };
}

export async function findConversationDetailRowRepo(
  orgId: string,
  conversationId: string,
  userId: string,
) {
  const db = getDb();
  const unreadSubquery = sql<number>`(
    SELECT COUNT(*)::int
    FROM messages m
    LEFT JOIN conversation_reads cr
      ON cr.conversation_id = ${conversations.id} AND cr.user_id = ${userId}
    WHERE m.conversation_id = ${conversations.id}
      AND m.direction = 'inbound'
      AND m.created_at > COALESCE(cr.last_read_at, '1970-01-01T00:00:00Z'::timestamptz)
  )`;

  const lastDirSubquery = sql<"inbound" | "outbound" | "internal_note" | null>`(
    SELECT m.direction
    FROM messages m
    WHERE m.conversation_id = ${conversations.id}
      AND m.direction IN ('inbound', 'outbound')
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 1
  )`;

  const [row] = await db
    .select({
      conv: conversations,
      contact: contacts,
      lead: leads,
      assigneeName: users.name,
      unreadMessagesCount: unreadSubquery,
      lastMessageDirection: lastDirSubquery,
    })
    .from(conversations)
    .innerJoin(contacts, eq(conversations.contactId, contacts.id))
    .leftJoin(leads, eq(conversations.leadId, leads.id))
    .leftJoin(users, eq(conversations.assignedToId, users.id))
    .where(
      and(
        eq(conversations.orgId, orgId),
        eq(conversations.id, conversationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function loadInboxLeadContextRepo(
  orgId: string,
  leadId: string,
) {
  const db = getDb();
  const [row] = await db
    .select({
      lead: leads,
      ownerName: users.name,
      project: projects,
      campaignName: campaigns.name,
    })
    .from(leads)
    .leftJoin(users, eq(leads.ownerId, users.id))
    .leftJoin(projects, eq(leads.projectId, projects.id))
    .leftJoin(campaigns, eq(leads.campaignId, campaigns.id))
    .where(and(eq(leads.orgId, orgId), eq(leads.id, leadId)))
    .limit(1);

  if (!row) return null;

  const [consentRows, taskRows, holdRows, plotRows] = await Promise.all([
    db
      .select({
        purpose: consentRecords.purpose,
        status: consentRecords.status,
      })
      .from(consentRecords)
      .where(eq(consentRecords.contactId, row.lead.contactId))
      .orderBy(desc(consentRecords.consentedAt)),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        taskType: tasks.taskType,
        status: tasks.status,
        dueAt: tasks.dueAt,
        assignedToName: users.name,
      })
      .from(tasks)
      .leftJoin(users, eq(tasks.assignedToId, users.id))
      .where(eq(tasks.leadId, leadId))
      .orderBy(asc(tasks.status), asc(tasks.dueAt))
      .limit(15),
    db
      .select({
        holdId: inventoryHolds.id,
        expiresAt: inventoryHolds.expiresAt,
        plotNumber: plots.plotNumber,
        surveyNumber: parcels.surveyNumber,
      })
      .from(inventoryHolds)
      .leftJoin(plots, eq(inventoryHolds.plotId, plots.id))
      .leftJoin(parcels, eq(inventoryHolds.parcelId, parcels.id))
      .where(
        and(
          eq(inventoryHolds.orgId, orgId),
          eq(inventoryHolds.leadId, leadId),
          isNull(inventoryHolds.releasedAt),
        ),
      ),
    row.lead.interestedPlotIds.length > 0
      ? db
          .select({
            id: plots.id,
            plotNumber: plots.plotNumber,
            areaSqft: plots.areaSqft,
            status: plots.status,
          })
          .from(plots)
          .where(inArray(plots.id, row.lead.interestedPlotIds))
      : Promise.resolve([]),
  ]);

  return { row, consentRows, taskRows, holdRows, plotRows };
}

export async function listConversationMessagesRepo(params: {
  orgId: string;
  conversationId: string;
  cursor?: string;
  limit: number;
}) {
  const db = getDb();
  const conditions: SQL[] = [
    eq(messages.orgId, params.orgId),
    eq(messages.conversationId, params.conversationId),
  ];

  const parsedCursor = decodeCursor(params.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(messages.createdAt, parsedCursor.ts),
        and(
          eq(messages.createdAt, parsedCursor.ts),
          lt(messages.id, parsedCursor.id),
        ),
      )!,
    );
  }

  const rows = await db
    .select({
      msg: messages,
      senderName: users.name,
      templateName: messageTemplates.name,
    })
    .from(messages)
    .leftJoin(users, eq(messages.senderUserId, users.id))
    .leftJoin(messageTemplates, eq(messages.templateId, messageTemplates.id))
    .where(and(...conditions))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(params.limit + 1);

  const hasMore = rows.length > params.limit;
  const sliced = hasMore ? rows.slice(0, params.limit) : rows;
  const oldest = sliced[sliced.length - 1];
  const nextCursor =
    hasMore && oldest
      ? encodeCursor(oldest.msg.createdAt, oldest.msg.id)
      : null;

  // Return chronologically ascending for thread UI
  return {
    items: sliced.reverse(),
    nextCursor,
    hasMore,
  };
}

export async function upsertConversationReadRepo(
  orgId: string,
  userId: string,
  conversationId: string,
  readAt: Date = new Date(),
): Promise<void> {
  const db = getDb();
  await db
    .insert(conversationReads)
    .values({
      orgId,
      userId,
      conversationId,
      lastReadAt: readAt,
      updatedAt: readAt,
    })
    .onConflictDoUpdate({
      target: [conversationReads.userId, conversationReads.conversationId],
      set: {
        lastReadAt: sql`GREATEST(${conversationReads.lastReadAt}, ${readAt.toISOString()}::timestamptz)`,
        updatedAt: readAt,
      },
    });
}

export async function ensureLeadConversationRepo(orgId: string, leadId: string) {
  const db = getDb();
  const [existing] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.orgId, orgId), eq(conversations.leadId, leadId)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);

  if (existing) {
    return existing.id;
  }

  const [leadRow] = await db
    .select({
      id: leads.id,
      contactId: leads.contactId,
      ownerId: leads.ownerId,
    })
    .from(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.id, leadId)))
    .limit(1);

  if (!leadRow) return null;

  const [identityRow] = await db
    .select({ id: contactIdentities.id })
    .from(contactIdentities)
    .where(
      and(
        eq(contactIdentities.orgId, orgId),
        eq(contactIdentities.contactId, leadRow.contactId),
      ),
    )
    .limit(1);

  const [created] = await db
    .insert(conversations)
    .values({
      orgId,
      leadId: leadRow.id,
      contactId: leadRow.contactId,
      contactIdentityId: identityRow?.id ?? null,
      assignedToId: leadRow.ownerId,
      channel: "whatsapp",
      status: "open",
      lastInboundAt: null,
      lastMessageAt: new Date(),
      lastMessagePreview: null,
    })
    .returning({ id: conversations.id });

  return created?.id ?? null;
}

export async function listAssignableStaffRepo(orgId: string) {
  const db = getDb();
  return db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
    })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        eq(users.isActive, true),
        inArray(users.role, ["owner_admin", "manager", "agent"]),
      ),
    )
    .orderBy(asc(users.name));
}

export async function insertInboundNotificationTx(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  params: {
    orgId: string;
    assignedUserId: string | null;
    conversationId: string;
    senderName: string;
    preview: string;
  },
) {
  if (params.assignedUserId) {
    await tx.insert(notifications).values({
      orgId: params.orgId,
      userId: params.assignedUserId,
      type: "inbox_message_received",
      title: `New message from ${params.senderName}`,
      body: params.preview.slice(0, 140),
      linkUrl: `/inbox?conversationId=${params.conversationId}`,
    });
    return;
  }

  const managers = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.orgId, params.orgId),
        eq(users.isActive, true),
        inArray(users.role, ["owner_admin", "manager"]),
      ),
    );

  if (managers.length > 0) {
    await tx.insert(notifications).values(
      managers.map((m) => ({
        orgId: params.orgId,
        userId: m.id,
        type: "inbox_message_received",
        title: `Unassigned reply from ${params.senderName}`,
        body: params.preview.slice(0, 140),
        linkUrl: `/inbox?conversationId=${params.conversationId}`,
      })),
    );
  }
}

export async function recordConversationLeadEventTx(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  params: {
    orgId: string;
    leadId: string | null;
    actorId: string | null;
    eventType: string;
    summary: string;
    metadata?: Record<string, unknown>;
  },
) {
  if (!params.leadId) return;
  await tx.insert(leadEvents).values({
    orgId: params.orgId,
    leadId: params.leadId,
    actorId: params.actorId,
    eventType: params.eventType,
    summary: params.summary,
    metadata: params.metadata ?? null,
  });
}
