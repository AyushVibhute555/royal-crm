import { closePool } from "../src/db/client.js";
import { resetAndReseedDemoData } from "../src/db/seed/reset.js";

resetAndReseedDemoData()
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
