const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

if (process.platform === "win32") {
  const enginesDirectory = path.dirname(require.resolve("@prisma/engines/package.json"));
  const schemaEngine = path.join(enginesDirectory, "schema-engine-windows.exe");
  const queryEngine = path.join(enginesDirectory, "query_engine-windows.dll.node");

  if (existsSync(schemaEngine)) process.env.PRISMA_SCHEMA_ENGINE_BINARY = schemaEngine;
  if (existsSync(queryEngine)) process.env.PRISMA_QUERY_ENGINE_LIBRARY = queryEngine;
}

const prismaPackage = path.dirname(require.resolve("prisma/package.json"));
const prismaCli = path.join(prismaPackage, "build", "index.js");
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: process.env,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
