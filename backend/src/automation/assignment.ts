import { and, count, eq, inArray, sql } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { leads, settings, users } from "../db/schema/index.js";
import type { AssignStrategy } from "./types.js";

export interface AdvisorCandidate {
  id: string;
  name: string;
  email: string;
  activeLeadCount: number;
  languages: string[];
  projectIds: string[];
}

export interface LeadAssignmentInput {
  preferredLanguage: string;
  projectId: string | null;
}

const DEFAULT_AGENT_LANGUAGES: Record<string, string[]> = {
  "agent@royalinfra.demo": ["en", "kn"],
  "agent2@royalinfra.demo": ["en", "kn", "hi"],
  "agent3@royalinfra.demo": ["en", "hi"],
  "agent4@royalinfra.demo": ["en", "kn"],
  "agent5@royalinfra.demo": ["en", "hi"],
  "agent6@royalinfra.demo": ["en", "kn"],
};

/**
 * Pure deterministic advisor selection function used by automation `assign`
 * actions across all five routing strategies.
 */
export function pickAdvisorCandidate(params: {
  candidates: readonly AdvisorCandidate[];
  lead: LeadAssignmentInput;
  strategy: AssignStrategy;
  roundRobinCursor: number;
}): { advisor: AdvisorCandidate | null; nextCursor: number; reason: string } {
  const { candidates, lead, strategy, roundRobinCursor } = params;
  if (candidates.length === 0) {
    return {
      advisor: null,
      nextCursor: roundRobinCursor,
      reason: "No active advisors available",
    };
  }

  let pool = [...candidates];
  let poolReason = "All active advisors";

  if (strategy === "by_language" || strategy === "by_language_and_round_robin") {
    const langPool = candidates.filter((c) =>
      c.languages.includes(lead.preferredLanguage),
    );
    if (langPool.length > 0) {
      pool = langPool;
      poolReason = `Advisors supporting ${lead.preferredLanguage.toUpperCase()}`;
    }
  } else if (strategy === "by_project" && lead.projectId) {
    const projPool = candidates.filter((c) =>
      c.projectIds.includes(lead.projectId!),
    );
    if (projPool.length > 0) {
      pool = projPool;
      poolReason = "Project-specialized advisors";
    }
  }

  if (strategy === "least_loaded") {
    const sorted = [...pool].sort((a, b) => {
      if (a.activeLeadCount !== b.activeLeadCount) {
        return a.activeLeadCount - b.activeLeadCount;
      }
      return a.name.localeCompare(b.name);
    });
    const picked = sorted[0]!;
    return {
      advisor: picked,
      nextCursor: roundRobinCursor,
      reason: `Least loaded (${picked.activeLeadCount} active leads)`,
    };
  }

  const ordered = [...pool].sort((a, b) => a.name.localeCompare(b.name));
  const idx = Math.abs(roundRobinCursor) % ordered.length;
  const picked = ordered[idx]!;
  return {
    advisor: picked,
    nextCursor: roundRobinCursor + 1,
    reason: `${poolReason} • rotation slot ${idx + 1}/${ordered.length}`,
  };
}

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export async function selectAdvisorForLeadTx(params: {
  tx: DbTx;
  orgId: string;
  lead: LeadAssignmentInput;
  strategy: AssignStrategy;
}): Promise<{ advisorId: string | null; advisorName: string | null; reason: string }> {
  const { tx, orgId, lead, strategy } = params;

  const agentRows = await tx
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
    })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        eq(users.role, "agent"),
        eq(users.isActive, true),
      ),
    );

  if (agentRows.length === 0) {
    return {
      advisorId: null,
      advisorName: null,
      reason: "No active agents in organization",
    };
  }

  const agentIds = agentRows.map((a) => a.id);
  const [loadRows, projectRows, settingRows] = await Promise.all([
    tx
      .select({
        ownerId: leads.ownerId,
        cnt: count(),
      })
      .from(leads)
      .where(
        and(
          eq(leads.orgId, orgId),
          eq(leads.status, "active"),
          inArray(leads.ownerId, agentIds),
        ),
      )
      .groupBy(leads.ownerId),
    tx
      .select({
        ownerId: leads.ownerId,
        projectId: leads.projectId,
      })
      .from(leads)
      .where(and(eq(leads.orgId, orgId), inArray(leads.ownerId, agentIds)))
      .groupBy(leads.ownerId, leads.projectId),
    tx
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(
        and(
          eq(settings.orgId, orgId),
          sql`${settings.key} IN ('round_robin_cursor', 'advisor_routing_profiles')`,
        ),
      ),
  ]);

  const loadMap = new Map<string, number>();
  for (const r of loadRows) {
    if (r.ownerId) loadMap.set(r.ownerId, Number(r.cnt));
  }

  const projMap = new Map<string, Set<string>>();
  for (const r of projectRows) {
    if (r.ownerId && r.projectId) {
      const s = projMap.get(r.ownerId) ?? new Set<string>();
      s.add(r.projectId);
      projMap.set(r.ownerId, s);
    }
  }

  const cursorRow = settingRows.find((s) => s.key === "round_robin_cursor");
  const currentCursor =
    cursorRow?.value &&
    typeof cursorRow.value === "object" &&
    "cursor" in cursorRow.value
      ? Number((cursorRow.value as { cursor?: unknown }).cursor ?? 0) || 0
      : 0;

  const profilesRow = settingRows.find((s) => s.key === "advisor_routing_profiles");
  const customProfiles =
    profilesRow?.value && typeof profilesRow.value === "object"
      ? (profilesRow.value as Record<string, { languages?: string[]; projectIds?: string[] }>)
      : {};

  const candidates: AdvisorCandidate[] = agentRows.map((a) => {
    const custom = customProfiles[a.id];
    const langs =
      custom?.languages ?? DEFAULT_AGENT_LANGUAGES[a.email] ?? ["en"];
    const pIds = custom?.projectIds ?? Array.from(projMap.get(a.id) ?? []);
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      activeLeadCount: loadMap.get(a.id) ?? 0,
      languages: langs,
      projectIds: pIds,
    };
  });

  const decision = pickAdvisorCandidate({
    candidates,
    lead,
    strategy,
    roundRobinCursor: currentCursor,
  });

  if (decision.advisor && decision.nextCursor !== currentCursor) {
    await tx
      .insert(settings)
      .values({
        orgId,
        key: "round_robin_cursor",
        value: { cursor: decision.nextCursor },
      })
      .onConflictDoUpdate({
        target: [settings.orgId, settings.key],
        set: { value: { cursor: decision.nextCursor }, updatedAt: new Date() },
      });
  }

  return {
    advisorId: decision.advisor?.id ?? null,
    advisorName: decision.advisor?.name ?? null,
    reason: decision.reason,
  };
}
