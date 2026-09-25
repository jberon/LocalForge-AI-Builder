// Static inventory only. Does not import application code, contact providers, or execute tests.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const slash = (path) => path.replaceAll("\\", "/");
const roots = ["client/src", "client/replit_integrations", "server", "shared", "electron", "script", "scripts", "e2e", "migrations", ".github/workflows"];
const extensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".html", ".sql", ".sh", ".yml", ".yaml", ".plist", ".nix", ".command"]);
const rootFiles = [...readdirSync(root).filter((name) =>
  /^(?:.+\.(?:ts|tsx|js|mjs|cjs|sh|command|nix)|(?:package|components|tsconfig(?:\..+)?|electron-builder)\.json|\.replit)$/.test(name)
  && !["test_results.json", "package-lock.json"].includes(name)
), "client/index.html", "client/components.json"].filter((p) => existsSync(join(root, p))).sort();
const excludedDirs = new Set(["node_modules", "dist", "coverage", "test-results", ".git", ".cache", ".data", "attached_assets", "public"]);
function walk(dir) {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return excludedDirs.has(entry.name) ? [] : walk(path);
    return entry.isFile() && extensions.has(extname(path)) ? [path] : [];
  });
}
const paths = [...new Set([...roots.flatMap(walk), ...rootFiles.filter((p) => existsSync(join(root, p)))])].sort();
const pathSet = new Set(paths);
const text = (p) => readFileSync(join(root, p), "utf8");
const reviews = ["data-safety.md", "security-review.md", "streaming.md", "secret-redaction.md", "local-final-review.md"];
const reviewedBy = new Map();
for (const doc of reviews) {
  const body = text(`docs/quality/${doc}`);
  for (const path of paths) {
    // Explicit backtick-cited paths only, including citations ending in :line.
    if (body.includes(`\`${path}\``) || body.includes(`\`${path}:`)) {
      reviewedBy.set(path, [...(reviewedBy.get(path) ?? []), `docs/quality/${doc}`]);
    }
  }
}
const tests = paths.filter((p) => /(?:\.test|\.spec)\.[cm]?[jt]sx?$/.test(p));
const links = new Map(paths.map((p) => [p, []]));
function attach(source, test) {
  if (source !== test && pathSet.has(source) && !links.get(source).includes(test)) links.get(source).push(test);
}
for (const test of tests) {
  // Exact filename convention and literal relative imports only; no assertion about tests running.
  const candidate = test.replace(/\.(?:logic\.)?(?:test|spec)(\.[cm]?[jt]sx?)$/, "$1");
  attach(candidate, test);
  for (const [, specifier] of text(test).matchAll(/(?:from\s*|import\s*|require\s*\()\s*["'](\.[^"']+)["']/g)) {
    const target = slash(relative(root, resolve(root, dirname(test), specifier)));
    const base = target.replace(/\.(?:js|jsx|ts|tsx)$/, "");
    for (const suffix of ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"]) attach(base + suffix, test);
  }
}
const status = (path) => reviewedBy.has(path) ? "reviewed" : links.get(path)?.length ? "test-linked" : "inventoried-only";
const sources = paths.map((path) => ({
  path,
  area: path.split("/")[0],
  kind: tests.includes(path) ? "test" : path.endsWith(".sql") ? "migration" : "source",
  status: status(path),
  reviewedBy: reviewedBy.get(path) ?? [],
  testFiles: [...(links.get(path) ?? [])].sort(),
}));
const routeRegistry = text("server/routes.ts");
const mounts = [...routeRegistry.matchAll(/app\.use\("([^"]+)"[\s\S]{0,110}?,\s*(\w+Routes)\)/g)]
  .map(([, prefix, name]) => ({ prefix, name }));
const imports = new Map([...routeRegistry.matchAll(/import\s+(\w+Routes)(?:\s*,[^;]*)?\s+from\s+"(\.\/routes\/[^"]+)"/g)]
  .map(([, name, target]) => [name, `server/${target.slice(2)}`]));
function endpoints(path) {
  const body = text(path);
  return [...body.matchAll(/\b(?:router|app)\.(get|post|put|patch|delete|all|use)\(\s*["'`]([^"'`]+)["'`]/g)]
    .map(([, method, subpath]) => ({ method: method.toUpperCase(), localPath: subpath }));
}
const routeFiles = paths.filter((p) => (p.startsWith("server/routes/") || p === "server/routes.ts")
  && !tests.includes(p) && /\.(?:ts|tsx)$/.test(p));
const routeGroups = routeFiles.map((path) => {
  const suffix = path === "server/routes.ts" ? "root" : path.slice("server/routes/".length).replace(/(?:\.routes)?\.ts$/, "");
  const names = [...imports].filter(([, target]) => path === target + ".ts" || path === target + "/index.ts").map(([name]) => name);
  return {
    id: suffix, source: path, status: status(path),
    mountPrefixes: [...new Set(mounts.filter((m) => names.includes(m.name)).map((m) => m.prefix))].sort(),
    mountResolution: path === "server/routes.ts" ? "top-level" : names.length ? "direct registry" : "nested or unverified",
    declaredEndpoints: endpoints(path), testFiles: links.get(path) ?? [],
  };
});
const app = text("client/src/App.tsx");
const pagePaths = [...app.matchAll(/<Route\s+path="([^"]+)"\s+component=\{(\w+)\}/g)]
  .map(([, url, component]) => ({ url, component }));
const uiFiles = paths.filter((p) => p.startsWith("client/src/components/") && p.endsWith(".tsx") && !tests.includes(p));
const uiFeatures = uiFiles.map((path) => ({
  id: path.slice("client/src/components/".length).replace(/\.tsx$/, ""),
  source: path,
  category: path.split("/").length > 4 ? path.split("/")[3] : "standalone",
  status: status(path), testFiles: links.get(path) ?? [],
}));
const pages = paths.filter((p) => p.startsWith("client/src/pages/") && p.endsWith(".tsx") && !tests.includes(p))
  .map((path) => ({
    source: path, routes: pagePaths.filter((r) => path.endsWith(`/pages/${r.url === "/" ? "home" : r.url.split("/")[1]}.tsx`)).map((r) => r.url),
    status: status(path), testFiles: links.get(path) ?? [],
  }));
const inventory = {
  schemaVersion: 1,
  generatedBy: "node scripts/generate-quality-inventory.mjs",
  scope: {
    included: "All eligible first-party text source under the listed roots, plus explicit root-level build/test configs; migration SQL is included.",
    roots, rootFiles,
    extensions: [...extensions].sort(),
    excluded: [
      "Dependencies and generated output: node_modules, client/node_modules, dist, coverage, test-results, .cache, .data, .git",
      "Non-source assets and binaries: attached_assets, client/public, electron/assets, LocalForge.app, generated-icon.png",
      "Generated migration metadata JSON (migrations/meta), lockfile, historical test results, snapshots, local secrets and user data",
      "Documentation and prose are review evidence, not application source; root-level files only via the rootFiles selector",
    ],
    caveats: "Static filesystem and literal-pattern inventory, not a reachable-code audit. Dynamic mounts/imports, nonliteral endpoints and runtime behavior require manual verification.",
  },
  semantics: {
    reviewed: "Explicit path cited in an existing scoped quality source review; not proof of runtime correctness.",
    "test-linked": "Literal relative import or same-name test file exists; link does not encode whether this test was collected, run, or passed. See docs/quality/baseline.md for separately recorded aggregate executions.",
    "inventoried-only": "Discovered without explicit scoped review citation or mechanically linked test.",
    execution: "No tests, browsers, builds, API calls or AI calls executed by this generator.",
  },
  summary: {
    sourceFiles: sources.length, testFiles: tests.length, routeModules: routeGroups.length,
    uiComponents: uiFeatures.length, pages: pages.length,
    byStatus: Object.fromEntries(["reviewed", "test-linked", "inventoried-only"].map((s) => [s, sources.filter((p) => p.status === s).length])),
  },
  sources, routeGroups, ui: { pages, features: uiFeatures,
    supportFiles: paths.filter((p) => p.startsWith("client/src/hooks/") || p.startsWith("client/src/contexts/") || p.startsWith("client/src/lib/")).filter((p) => !tests.includes(p)),
  },
};
const output = JSON.stringify(inventory, null, 2) + "\n";
const destination = join(root, "docs/quality/inventory.json");
if (process.argv.includes("--check")) {
  if (!existsSync(destination) || readFileSync(destination, "utf8") !== output) {
    console.error("Quality inventory is stale. Run node scripts/generate-quality-inventory.mjs");
    process.exitCode = 1;
  } else console.log("Quality inventory is current.");
} else {
  writeFileSync(destination, output);
  console.log(`Inventoried ${sources.length} files, ${routeGroups.length} route modules, ${uiFeatures.length} UI components.`);
}