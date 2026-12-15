import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import type { Database } from "../client.js";
import { accounts, organizations, teams, users } from "../schema/index.js";
import type { UserRole } from "../../middleware/authz.js";
import { deterministicUuid } from "./rng.js";

export interface DemoUserSpec {
  key: string;
  name: string;
  email: string;
  role: UserRole;
  teamKey: string;
  phone: string;
  isPrimaryRoleDemo: boolean;
}

export const DEMO_USERS: readonly DemoUserSpec[] = [
  {
    key: "owner",
    name: "Vikramaditya Rao",
    email: "owner@royalinfra.demo",
    role: "owner_admin",
    teamKey: "bengaluru-sales",
    phone: "+919000010001",
    isPrimaryRoleDemo: true,
  },
  {
    key: "manager",
    name: "Ananya Deshmukh",
    email: "manager@royalinfra.demo",
    role: "manager",
    teamKey: "bengaluru-sales",
    phone: "+919000010002",
    isPrimaryRoleDemo: true,
  },
  {
    key: "agent-1",
    name: "Karthik Gowda",
    email: "agent@royalinfra.demo",
    role: "agent",
    teamKey: "bengaluru-sales",
    phone: "+919000010003",
    isPrimaryRoleDemo: true,
  },
  {
    key: "marketing",
    name: "Meera Nair",
    email: "marketing@royalinfra.demo",
    role: "marketing",
    teamKey: "growth-marketing",
    phone: "+919000010004",
    isPrimaryRoleDemo: true,
  },
  {
    key: "agent-2",
    name: "Sneha Kulkarni",
    email: "agent2@royalinfra.demo",
    role: "agent",
    teamKey: "bengaluru-sales",
    phone: "+919000010005",
    isPrimaryRoleDemo: false,
  },
  {
    key: "agent-3",
    name: "Rohan Hegde",
    email: "agent3@royalinfra.demo",
    role: "agent",
    teamKey: "bengaluru-sales",
    phone: "+919000010006",
    isPrimaryRoleDemo: false,
  },
  {
    key: "agent-4",
    name: "Divya Shetty",
    email: "agent4@royalinfra.demo",
    role: "agent",
    teamKey: "mysuru-regional",
    phone: "+919000010007",
    isPrimaryRoleDemo: false,
  },
  {
    key: "agent-5",
    name: "Prashanth Patil",
    email: "agent5@royalinfra.demo",
    role: "agent",
    teamKey: "mysuru-regional",
    phone: "+919000010008",
    isPrimaryRoleDemo: false,
  },
  {
    key: "agent-6",
    name: "Nandini Murthy",
    email: "agent6@royalinfra.demo",
    role: "agent",
    teamKey: "mysuru-regional",
    phone: "+919000010009",
    isPrimaryRoleDemo: false,
  },
];

export interface SeededUsersResult {
  orgId: string;
  usersByKey: Map<string, { id: string; spec: DemoUserSpec }>;
  agentIds: string[];
  ownerId: string;
  managerId: string;
  marketingId: string;
}

export async function seedOrganizationAndUsers(
  db: Database,
  demoPassword: string,
): Promise<SeededUsersResult> {
  const orgId = deterministicUuid("org:royal-infra-realty");
  const [existingOrg] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.slug, "royal-infra-realty"))
    .limit(1);

  const resolvedOrgId = existingOrg?.id ?? orgId;
  if (!existingOrg) {
    await db.insert(organizations).values({
      id: resolvedOrgId,
      name: "Royal Infra Realty",
      slug: "royal-infra-realty",
      brandColor: "#292722",
    });
  }

  const teamDefs = [
    { key: "bengaluru-sales", name: "Bengaluru Sales", city: "Bengaluru" },
    { key: "mysuru-regional", name: "Mysuru & Regional", city: "Mysuru" },
    { key: "growth-marketing", name: "Growth Marketing", city: "Bengaluru" },
  ] as const;

  const teamIds = new Map<string, string>();
  for (const teamDef of teamDefs) {
    const id = deterministicUuid(`team:${teamDef.key}`);
    teamIds.set(teamDef.key, id);
    await db
      .insert(teams)
      .values({ id, orgId: resolvedOrgId, name: teamDef.name, city: teamDef.city })
      .onConflictDoUpdate({
        target: teams.id,
        set: { name: teamDef.name, city: teamDef.city },
      });
  }

  const passwordHash = await hashPassword(demoPassword);
  const usersByKey = new Map<string, { id: string; spec: DemoUserSpec }>();
  const agentIds: string[] = [];

  for (const spec of DEMO_USERS) {
    const deterministicId = deterministicUuid(`user:${spec.key}`);
    const teamId = teamIds.get(spec.teamKey) ?? null;

    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, spec.email))
      .limit(1);

    const userId = existingByEmail?.id ?? deterministicId;

    if (existingByEmail) {
      await db
        .update(users)
        .set({
          orgId: resolvedOrgId,
          teamId,
          name: spec.name,
          role: spec.role,
          phone: spec.phone,
          isActive: true,
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    } else {
      await db.insert(users).values({
        id: userId,
        orgId: resolvedOrgId,
        teamId,
        name: spec.name,
        email: spec.email,
        emailVerified: true,
        phone: spec.phone,
        role: spec.role,
        preferredUnit: "sqft",
        isActive: true,
      });
    }

    const [existingAccount] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.userId, userId))
      .limit(1);

    if (existingAccount) {
      await db
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(eq(accounts.id, existingAccount.id));
    } else {
      await db.insert(accounts).values({
        id: randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });
    }

    usersByKey.set(spec.key, { id: userId, spec });
    if (spec.role === "agent") {
      agentIds.push(userId);
    }
  }

  return {
    orgId: resolvedOrgId,
    usersByKey,
    agentIds,
    ownerId: usersByKey.get("owner")!.id,
    managerId: usersByKey.get("manager")!.id,
    marketingId: usersByKey.get("marketing")!.id,
  };
}
