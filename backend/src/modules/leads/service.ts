import {
  AuthorizationError,
  getLeadOwnerFilter,
  type AuthUserContext,
} from "../../middleware/authz.js";
import { findLeadsForScope } from "./repository.js";
import { serializeLeadForRole, type SerializedLead } from "./serializers.js";

export async function listScopedLeads(
  user: AuthUserContext,
  limit: number,
): Promise<{
  role: AuthUserContext["role"];
  scope: "all" | "owner_only";
  items: SerializedLead[];
}> {
  const ownerFilter = getLeadOwnerFilter(user);
  if (ownerFilter.mode === "forbidden") {
    throw new AuthorizationError(
      "Individual lead records are restricted for this role",
      403,
    );
  }

  const rows = await findLeadsForScope({
    orgId: user.orgId,
    ownerId: ownerFilter.mode === "owner_only" ? ownerFilter.ownerId : undefined,
    limit,
  });

  return {
    role: user.role,
    scope: ownerFilter.mode,
    items: rows.map((row) => serializeLeadForRole(row, user.role)),
  };
}
