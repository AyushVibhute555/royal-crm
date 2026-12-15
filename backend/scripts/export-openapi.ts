import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(__dirname, "../openapi.json");

async function main() {
  const app = await buildApp();
  await app.ready();
  const document = app.swagger();
  await fs.writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await app.close();
  console.log(`OpenAPI specification exported to ${outputPath}`);
}

main().catch((error) => {
  console.error("Failed to export OpenAPI document:", error);
  process.exit(1);
});
