import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const vitest = join(root, "node_modules", "vitest", "vitest.mjs");
const guard = fileURLToPath(new URL("./quality-network-guard.mjs", import.meta.url));
const suites = {
  client: "vitest.client.config.ts",
  server: "vitest.config.ts",
  shared: "vitest.shared.config.ts",
};
const mode = process.argv[2];
if (!["client", "server", "shared", "unit", "coverage", "integration"].includes(mode) || process.argv.length !== 3) {
  console.error("Usage: node scripts/quality-run.mjs client|server|shared|unit|coverage|integration");
  process.exit(2);
}

if (mode === "integration") {
  // The existing live tests write projects, jobs and feedback to localhost:5000.
  // No automated discovery of a running server can establish that its data is disposable.
  if (process.env.QUALITY_DISPOSABLE_SERVER !== "I_CONFIRM_PORT_5000_IS_DISPOSABLE") {
    console.error("Refusing live integration tests. Start an isolated disposable server on localhost:5000 with a throwaway database/storage, then explicitly set QUALITY_DISPOSABLE_SERVER=I_CONFIRM_PORT_5000_IS_DISPOSABLE. Never target the normal development server.");
    process.exit(2);
  }
  const result = spawnSync(process.execPath, [vitest, "run", "--config", "vitest.integration.config.ts"], {
    cwd: root, stdio: "inherit", env: { ...process.env, NODE_ENV: "test" },
  });
  process.exit(result.status ?? 1);
}

const tempHome = mkdtempSync(join(tmpdir(), "localforge-quality-"));
try {
  // Allowlist instead of copying the shell environment: no DATABASE_URL, tokens,
  // cloud provider keys, or user home directory reach a unit-test worker.
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: tempHome,
    TMPDIR: tempHome,
    XDG_CONFIG_HOME: tempHome,
    XDG_DATA_HOME: tempHome,
    DOTENV_CONFIG_PATH: "/dev/null",
    TZ: "UTC",
    NODE_ENV: "test",
    CI: process.env.CI ?? "",
    NODE_OPTIONS: `--max-old-space-size=768 --import=${guard}`,
  };
  const selected = mode === "unit" || mode === "coverage"
    ? ["client", "server", "shared"] : [mode];
  for (const suite of selected) {
    console.log(`\nRunning ${suite} ${mode === "coverage" ? "coverage" : "unit"} tests`);
    const result = spawnSync(process.execPath, [
      vitest, "run", "--config", suites[suite],
      ...(mode === "coverage" ? ["--coverage"] : []),
    ], { cwd: root, stdio: "inherit", env });
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }
} finally {
  rmSync(tempHome, { recursive: true, force: true });
}