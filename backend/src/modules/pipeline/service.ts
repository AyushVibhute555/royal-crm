import type { z } from "zod";
import {
  AuthorizationError,
  getLeadOwnerFilter,
  type AuthUserContext,
} from "../../middleware/authz.js";
import { serializeLeadForRole } from "../leads/serializers.js";
import {
  PIPELINE_STAGE_META,
  findPipelineColumn,
  type PipelineStageKey,
} from "./repository.js";
import type { pipelineQuerySchema } from "./schemas.js";

const SLA_THRESHOLD_MS = 15 * 60_000;

export async function getPipelineBoardService(
  user: AuthUserContext,
  query: z.infer<typeof pipelineQuerySchema>,
) {
  const filter = getLeadOwnerFilter(user);
  if (filter.mode === "forbidden" || !user.orgId) {
    throw new AuthorizationError(
      "Pipeline access is restricted for this role",
      403,
    );
  }

  const ownerOnlyUserId =
    filter.mode === "owner_only" ? filter.ownerId : undefined;
  const targetStages = query.stage
    ? PIPELINE_STAGE_META.filter((m) => m.stage === query.stage)
    : PIPELINE_STAGE_META;

  const now = Date.now();
  const limit = Math.min(query.limit, 50);

  const columns = await Promise.all(
    targetStages.map(async (meta) => {
      const col = await findPipelineColumn(
        {
          orgId: user.orgId,
          ownerOnlyUserId,
          q: query.q,
          source: query.source,
          campaignId: query.campaignId,
          projectId: query.projectId,
          ownerId: query.ownerId,
          tag: query.tag,
          offset: query.offset,
          limit,
        },
        meta.stage as PipelineStageKey,
      );

      const items = col.rows.map((row) => {
        const slaWarning =
          row.stage === "new" &&
          !row.firstResponseAt &&
          (row.slaBreachedAt !== null ||
            now - row.createdAt.getTime() > SLA_THRESHOLD_MS);
        return {
          ...serializeLeadForRole(row, user.role),
          slaWarning,
        };
      });

      return {
        stage: meta.stage,
        label: meta.label,
        totalCount: col.totalCount,
        totalValueInr: col.totalValueInr,
        hasMore: query.offset + items.length < col.totalCount,
        items,
      };
    }),
  );

  return {
    role: user.role,
    scope: filter.mode,
    columns,
  };
}
