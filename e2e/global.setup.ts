import "dotenv/config";
import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";

const TEST_PORTS = [4100, 3100] as const;

async function assertPortFree(port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tester = net.createServer();
    tester.once("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        reject(
          new Error(
            `Fixed Playwright test port ${port} is already in use; stop the running process instead of reusing it.`,
          ),
        );
      } else {
        reject(err);
      }
    });
    tester.once("listening", () => {
      tester.close((closeErr) => (closeErr ? reject(closeErr) : resolve()));
    });
    tester.listen(port, "127.0.0.1");
  });
}

export default async function globalSetup() {
  process.env.NODE_ENV = "test";
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error("DATABASE_URL_TEST is required");
  let dbName = "";
  try {
    dbName = decodeURIComponent(new URL(testUrl).pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("DATABASE_URL_TEST must be a valid PostgreSQL URL");
  }
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing test database: "${dbName}" must end with _test`);
  }

  for (const port of TEST_PORTS) {
    await assertPortFree(port);
  }

  process.env.DATABASE_URL_TEST = testUrl;
  process.env.DATABASE_URL = testUrl;

  const root = path.resolve(__dirname, "..");
  const tsxCli = path.resolve(root, "backend/node_modules/tsx/dist/cli.mjs");

  const migrateRes = spawnSync(process.execPath, [tsxCli, "scripts/migrate.ts"], {
    cwd: path.resolve(root, "backend"),
    env: process.env,
    encoding: "utf8",
  });
  if (migrateRes.status !== 0) {
    throw new Error(`${migrateRes.stderr || ""}${migrateRes.stdout || ""}` || "Test DB migrate failed");
  }

  const reset = spawnSync(
    process.execPath,
    [tsxCli, "scripts/seed-reset.ts", `--confirm=${dbName}`],
    {
      cwd: path.resolve(root, "backend"),
      env: process.env,
      encoding: "utf8",
    },
  );
  if (reset.status !== 0) {
    throw new Error(`${reset.stderr || ""}${reset.stdout || ""}` || "Test seed reset failed");
  }
  console.log(`Playwright test database: ${dbName} (ports 4100/3100 verified free)`);
}
