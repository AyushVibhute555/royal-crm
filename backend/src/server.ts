import { buildApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { closePool } from "./db/client.js";

async function start() {
  const env = getEnv();
  const app = await buildApp();

  let shuttingDown = false;
  async function shutdown(signal: string) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "Shutting down backend server");
    try {
      await app.close();
      await closePool();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "Error during graceful shutdown");
      process.exit(1);
    }
  }

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ port: env.PORT, host: env.HOST });
}

start().catch(async (error) => {
  console.error("Backend failed to start:", error);
  await closePool().catch(() => {});
  process.exit(1);
});
