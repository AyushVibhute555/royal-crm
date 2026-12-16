import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closePool, getDb, getPool } from "../src/db/client.js";
import { formatMigrationError } from "../src/db/migration-error.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Works from both `scripts/migrate.ts` (dev) and `dist/scripts/migrate.js` (prod)
const migrationsFolder = __dirname.endsWith(`${path.sep}dist${path.sep}scripts`)
  ? path.resolve(__dirname, "../../drizzle")
  : path.resolve(__dirname, "../drizzle");

async function main() {
  const pool = getPool();
  pool.on("connect", (client) => {
    client.on("notice", (msg) => {
      if (msg.message) {
        console.log(`[pg notice] ${msg.message}`);
      }
    });
  });
  const db = getDb();
  await migrate(db, { migrationsFolder });
  console.log("Database migrations applied successfully.");
}

main()
  .then(async () => {
    await closePool();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("Migration failed:", formatMigrationError(error));
    await closePool().catch(() => {});
    process.exit(1);
  });
