import { closePool } from "../src/db/client.js";
import { runDemoSeed } from "../src/db/seed/index.js";

runDemoSeed()
  .then(async (summary) => {
    console.log("Demo seed complete:", JSON.stringify(summary));
    await closePool();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(
      "Demo seed failed:",
      error instanceof Error ? error.message : error,
    );
    await closePool().catch(() => {});
    process.exit(1);
  });
