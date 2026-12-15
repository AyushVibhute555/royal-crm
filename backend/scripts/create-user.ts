import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { getFixtureUserEnv } from "../src/config/env.js";
import { closePool, getDb } from "../src/db/client.js";
import { accounts, organizations, users } from "../src/db/schema/index.js";
import type { UserRole } from "../src/middleware/authz.js";

export interface FixtureUserInput {
  email: string;
  name: string;
  password: string;
  role?: UserRole;
}

export async function ensureFixtureUser(input: FixtureUserInput) {
  const db = getDb();

  let [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.slug, "royal-infra-realty"))
    .limit(1);

  if (!org) {
    [org] = await db
      .insert(organizations)
      .values({
        name: "Royal Infra Realty",
        slug: "royal-infra-realty",
        brandColor: "#292722",
      })
      .returning();
  }

  if (!org) {
    throw new Error("Failed to ensure default organization");
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const passwordHash = await hashPassword(input.password);

  if (existing) {
    await db
      .update(users)
      .set({
        name: input.name,
        orgId: org.id,
        role: input.role ?? existing.role,
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));

    const [existingAccount] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.userId, existing.id))
      .limit(1);

    if (existingAccount) {
      await db
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(eq(accounts.id, existingAccount.id));
    } else {
      await db.insert(accounts).values({
        id: randomUUID(),
        accountId: existing.id,
        providerId: "credential",
        userId: existing.id,
        password: passwordHash,
      });
    }

    return { userId: existing.id, orgId: org.id, email: normalizedEmail };
  }

  const userId = randomUUID();
  await db.insert(users).values({
    id: userId,
    orgId: org.id,
    name: input.name,
    email: normalizedEmail,
    emailVerified: true,
    role: input.role ?? "owner_admin",
    preferredUnit: "sqft",
    isActive: true,
  });

  await db.insert(accounts).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
  });

  return { userId, orgId: org.id, email: normalizedEmail };
}

export async function deleteFixtureUser(email: string) {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  await db.delete(users).where(eq(users.email, normalizedEmail));
}

async function runFromCli() {
  const args = new Set(process.argv.slice(2));
  const fixtureEnv = getFixtureUserEnv();

  try {
    if (args.has("--cleanup")) {
      await deleteFixtureUser(fixtureEnv.email);
      console.log(`Fixture user removed: ${fixtureEnv.email.trim().toLowerCase()}`);
      return;
    }

    const password = args.has("--temp")
      ? `M0Verify!${randomBytes(6).toString("hex")}`
      : fixtureEnv.password;

    if (!password || password.length < 8) {
      throw new Error(
        "Set FIXTURE_USER_PASSWORD or DEMO_PASSWORD (min 8 chars), or pass --temp.",
      );
    }

    const result = await ensureFixtureUser({
      email: fixtureEnv.email,
      name: fixtureEnv.name,
      password,
      role: fixtureEnv.role,
    });
    console.log(`Fixture user ready: ${result.email} (role: ${fixtureEnv.role})`);
    if (args.has("--temp")) {
      console.log(`TEMP_PW=${password}`);
    }
  } finally {
    await closePool();
  }
}

const isCliEntry = process.argv[1]?.replace(/\\/g, "/").endsWith("create-user.ts");
if (isCliEntry) {
  runFromCli()
    .then(() => {
      process.exit(0);
    })
    .catch(async (err) => {
      console.error(
        "Fixture user command failed:",
        err instanceof Error ? err.message : err,
      );
      await closePool().catch(() => {});
      process.exit(1);
    });
}
