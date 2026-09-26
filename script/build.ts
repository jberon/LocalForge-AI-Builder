import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import { rm, readFile } from "fs/promises";

async function buildAll() {
  await rm("dist", { recursive: true, force: true });

  // Read version from package.json
  const pkg = JSON.parse(await readFile("package.json", "utf-8"));
  const version = pkg.version || "1.0.0";
  console.log(`Building version: ${version}`);

  console.log("building client...");
  await viteBuild();

  console.log("building server...");
  
  await esbuild({
    entryPoints: ["server/index.ts"],
    platform: "node",
    bundle: true,
    format: "cjs",
    outfile: "dist/index.cjs",
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.APP_VERSION": JSON.stringify(version),
    },
    // Playwright (loaded lazily by the E2E test runner) ships native browser
    // binaries and optional deps like chromium-bidi that cannot be bundled.
    // Keep it external so it is resolved from node_modules at runtime.
    external: ["playwright", "playwright-core", "@playwright/test", "chromium-bidi", "esbuild", "typescript"],
    minify: true,
    logLevel: "info",
  });
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
