import { closePool } from "../src/db/client.js";
import { resetAndReseedDemoData } from "../src/db/seed/reset.js";

const confirmArg = process.argv.find((arg) => arg.startsWith("--confirm="));
const confirmDatabase = confirmArg ? confirmArg.slice("--confirm=".length) : undefined;

resetAndReseedDemoData({ confirmDatabase })
  .then(async (summary) => {
    console.log("Demo reset & reseed complete:", JSON.stringify(summary));
    await closePool();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(
      "Demo reset failed:",
      error instanceof Error ? error.message : error,
    );
    await closePool().catch(() => {});
    process.exit(1);
  });
