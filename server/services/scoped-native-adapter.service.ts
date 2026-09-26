import { createServer } from "node:net";
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, posix, sep } from "node:path";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { build } from "esbuild";
import type { GeneratedFile, ProductBrief } from "@shared/schema";
import { getProvenStarter, STARTER_DEPENDENCIES } from "./proven-starters.service";
import type { VerificationAdapter } from "./scoped-verification.service";

const require = createRequire(typeof __filename === "string" ? __filename : import.meta.url);
const runner = resolve(process.cwd(), "server/services/scoped-native-runner.cjs");
export const BOUNDARY_IDS = ["launcher", "child-secret-denial", "child-write-denial", "outbound-denial",
  "disposable-storage", "cpu-memory-time-limits", "browser-boundary"];
const runtimeNames = ["starter-contract", "persistence", "interaction", "responsive"];
type Check = Awaited<ReturnType<VerificationAdapter["verify"]>>["checks"][number];
const checks = (names: string[], prefix: string, status: Check["status"], message: string): Check[] =>
  names.map(kind => ({ id: `${prefix}:${kind}`, kind: prefix, status, message }));
export function trustedStarterCriteria(criteria: ProductBrief["criteria"], result: Record<string, unknown>): Check[] {
  return criteria.filter(c => c.verification === "machine").map(c => ({
    id: `criterion:${c.id}`, kind: "machine",
    status: c.outcome === "Starter CRUD persists after reload" && result.persistence === true &&
      result.interaction === true && result.starterContract === true ? "passed" as const : "blocked" as const,
    message: c.outcome === "Starter CRUD persists after reload"
      ? "Explicit trusted first-party CRUD and reload definition."
      : "No trusted test definition for this exact acceptance outcome.",
  }));
}
const escaped = (s: string) => `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
function requireSafePath(path: string): string {
  const real = realpathSync(path);
  if (!real.startsWith("/") || /[\n\r\0]/.test(real)) throw new Error("Unsafe sandbox path");
  return real;
}
export async function inspectTrustedTree(path: string, limit = { count: 0, bytes: 0 }): Promise<void> {
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()))
    throw new Error("Trusted dependency contains a symlink or special file");
  if (++limit.count > 15000 || (limit.bytes += stat.isFile() ? stat.size : 0) > 50_000_000)
    throw new Error("Trusted dependency tree exceeded inspection budget");
  if (stat.isDirectory())
    for (const name of await readdir(path)) await inspectTrustedTree(join(path, name), limit);
}
async function browserExecutables(browserRoot: string, binary: string): Promise<string[]> {
  const files = [binary];
  const walk = async (path: string, depth: number) => {
    if (depth > 10 || files.length > 30) throw new Error("Unexpected browser executable tree");
    for (const name of await readdir(path)) {
      const file = join(path, name);
      const stat = await lstat(file);
      if (stat.isSymbolicLink()) throw new Error("Browser executable tree contains symlink");
      if (stat.isDirectory()) await walk(file, depth + 1);
      else if (stat.isFile() && /(?:Chromium|Chrome).+Helper/.test(name) && (stat.mode & 0o111)) files.push(requireSafePath(file));
    }
  };
  await walk(join(browserRoot, "Frameworks"), 0);
  return files;
}
async function launch(profile: string, home: string, input: string, mode: string,
  secret: string, forbiddenWrite: string, port: number, browser: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const args = ["/usr/bin/sandbox-exec", "-f", profile, process.execPath, runner,
    mode, input, secret, forbiddenWrite, String(port), browser];
  // The fixed shell executes no candidate source; resource limits are inherited
  // by sandbox-exec, Node and Chromium. The entire process group is killed on
  // cancellation or deadline. A failed ulimit blocks execution.
  const command = 'ulimit -t 25 && ulimit -v 4194304 && ulimit -u 48 && ulimit -f 32768 && exec "$@"';
  return new Promise((done, reject) => {
    const child = spawn("/bin/sh", ["-c", command, "scoped-limits", ...args], {
      cwd: home, detached: true,
      env: { HOME: home, TMPDIR: home, PATH: "/usr/bin:/bin", LANG: "C",
        PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1", XDG_CACHE_HOME: home },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "", stderr = "", failure = "", settled = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const kill = () => {
      if (child.pid) { try { process.kill(-child.pid, "SIGKILL"); } catch { /* already exited */ } }
    };
    const finish = (error?: Error, value?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (grace) clearTimeout(grace);
      signal.removeEventListener("abort", abort);
      // Also kill any descendants that outlived the launcher, on success.
      kill();
      if (error) reject(error); else done(value!);
    };
    const stop = (reason: string) => {
      if (failure) return;
      failure = reason;
      kill();
      // Resolve the launch regardless of whether pipe close arrives. The
      // process group is killed again before scratch files can be removed.
      grace = setTimeout(() => finish(new Error(reason)), 2000);
    };
    const cap = (current: string, value: Buffer) => {
      const next = current + value.toString("utf8");
      if (Buffer.byteLength(next) > 40_000) { stop("Sandbox output exceeded limit"); return current; }
      return next;
    };
    const timer = setTimeout(() => stop("Sandbox deadline exceeded"), 35_000);
    const abort = () => stop("Sandbox cancelled");
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    child.stdout.on("data", chunk => { stdout = cap(stdout, chunk); });
    child.stderr.on("data", chunk => { stderr = cap(stderr, chunk); });
    child.on("error", error => finish(error));
    child.on("close", code => {
      if (failure || code !== 0)
        return finish(new Error(failure || `Sandbox runner failed (${code}): ${stderr.slice(0, 700)}`));
      try { finish(undefined, JSON.parse(stdout.trim())); }
      catch { finish(new Error("Sandbox runner returned malformed evidence")); }
    });
  });
}

export async function trustedBundle(files: GeneratedFile[], root: string): Promise<string> {
  const map = new Map(files.map(f => [f.path, f.content]));
  const pkg = JSON.parse(map.get("package.json") ?? "null");
  if (!pkg || pkg.dependencies?.react !== STARTER_DEPENDENCIES.react ||
      pkg.dependencies?.["react-dom"] !== STARTER_DEPENDENCIES["react-dom"] ||
      pkg.devDependencies?.vite !== STARTER_DEPENDENCIES.vite)
    throw new Error("Trusted starter requires pinned package dependencies");
  if (require("react/package.json").version !== STARTER_DEPENDENCIES.react ||
      require("react-dom/package.json").version !== STARTER_DEPENDENCIES["react-dom"])
    throw new Error("Installed trusted React dependency versions differ from the approved starter pins");
  const candidates = ["src/main.jsx", "src/main.tsx"].filter(path => map.has(path));
  if (candidates.length !== 1) throw new Error("Trusted starter entry is missing or ambiguous");
  const output = await build({
    entryPoints: [`/candidate/${candidates[0]}`], bundle: true, write: false, format: "iife",
    platform: "browser", jsx: "automatic", logLevel: "silent", outdir: "/bundle",
    plugins: [{ name: "trusted-virtual-runtime", setup(plugin) {
      plugin.onResolve({ filter: /.*/ }, args => {
        if (args.path.startsWith("/candidate/")) return { path: args.path, namespace: "candidate" };
        if (args.namespace !== "candidate" && args.path.startsWith(".")) return undefined;
        if (args.path.startsWith(".")) {
          const base = args.importer.slice("/candidate/".length);
          const target = posix.normalize(posix.join(posix.dirname(base), args.path));
          const found = [target, ...[".js", ".jsx", ".ts", ".tsx", ".css", "/index.jsx", "/index.tsx"].map(ext => target + ext)]
            .find(path => map.has(path));
          return found ? { path: `/candidate/${found}`, namespace: "candidate" }
            : { errors: [{ text: `Missing virtual source ${args.path}` }] };
        }
        if (!["react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client",
          "scheduler", "scheduler/tracing"].includes(args.path))
          return { errors: [{ text: `Unapproved runtime dependency ${args.path}` }] };
        const resolved = require.resolve(args.path);
        const root = requireSafePath(resolve(process.cwd(), "node_modules",
          args.path.startsWith("react-dom") ? "react-dom" : args.path.startsWith("scheduler") ? "scheduler" : "react"));
        if (!requireSafePath(resolved).startsWith(root + sep)) return { errors: [{ text: "Dependency left trusted root" }] };
        return { path: resolved };
      });
      plugin.onLoad({ filter: /.*/, namespace: "candidate" }, args => {
        const path = args.path.slice("/candidate/".length);
        return { contents: map.get(path)!, loader: path.endsWith(".tsx") ? "tsx" : path.endsWith(".ts") ? "ts"
          : path.endsWith(".css") ? "css" : "jsx" };
      });
    } }],
  });
  const js = output.outputFiles?.find(f => f.path.endsWith(".js"))?.contents;
  if (!js || js.byteLength > 5_000_000) throw new Error("Trusted browser bundle exceeded budget");
  const css = output.outputFiles?.find(f => f.path.endsWith(".css"))?.text ?? "";
  const html = join(root, "index.html");
  await writeFile(join(root, "bundle.js"), js, { mode: 0o600 });
  await writeFile(html, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.replaceAll("</style", "<\\/style")}</style></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`, { mode: 0o600 });
  return html;
}

export const nativeRuntimeAdapter: VerificationAdapter = {
  async verify(files, signal, context) {
    const blocked = (why: string) => ({ checks: [
      ...checks(BOUNDARY_IDS, "boundary", "blocked", why),
      ...checks(runtimeNames, "runtime", "blocked", why),
    ] });
    if (process.platform !== "darwin" || !existsSync("/usr/bin/sandbox-exec"))
      return blocked("No supported native sandbox-exec launcher on this host; generated code was not run.");
    if (process.env.SCOPED_NATIVE_RUNNER_AUDITED !== "1")
      return blocked("Native runner is not independently qualified on this machine; an explicit audited opt-in is required before OS denial probes.");
    const starter = context?.starter && getProvenStarter(context.starter.id);
    if (!starter || starter.releaseSha256 !== context?.starter?.releaseSha256)
      return blocked("No matching pinned first-party starter; arbitrary generated app checks are unsupported.");
    let root = "", outside = "";
    let server: ReturnType<typeof createServer> | undefined;
    try {
      root = await mkdtemp(join(tmpdir(), "scoped-native-"));
      outside = await mkdtemp(join(tmpdir(), "scoped-denied-"));
      await chmod(root, 0o700); await chmod(outside, 0o700);
      const home = join(root, "home");
      await mkdir(home, { mode: 0o700 });
      const secret = join(outside, "secret-marker");
      const forbiddenWrite = join(outside, "write-marker");
      await writeFile(secret, "CANARY_ONLY_NOT_A_REAL_SECRET", { mode: 0o600 });
      const htmlPath = await trustedBundle(files, root);
      const { chromium } = await import("playwright");
      const browser = requireSafePath(chromium.executablePath());
      const browserRoot = dirname(dirname(browser));
      const node = requireSafePath(process.execPath);
      const runnerPath = requireSafePath(runner);
      const executablePaths = [node, ...await browserExecutables(browserRoot, browser)];
      const moduleRoot = join(root, "modules", "node_modules");
      await mkdir(moduleRoot, { recursive: true, mode: 0o700 });
      for (const name of ["playwright", "playwright-core"]) {
        const source = resolve(process.cwd(), "node_modules", name);
        await inspectTrustedTree(source);
        await cp(source, join(moduleRoot, name), { recursive: true, dereference: false });
        await inspectTrustedTree(join(moduleRoot, name));
      }
      const profile = join(root, "sandbox.sb");
      // No HOME, workspace or outside temp read access. Chromium's cache, temp
      // and profile are all inside the disposable private root; network is
      // denied, including loopback. Mac system libraries and fonts are read-only.
      const readRoots = [root, browserRoot,
        // Never allow /System itself: /System/Volumes/Data can alias user HOME.
        "/System/Library/Frameworks", "/System/Library/PrivateFrameworks",
        "/System/Library/Fonts", "/System/Library/CoreServices",
        "/usr/lib", "/usr/share", "/Library/Fonts"]
        .filter(existsSync).map(requireSafePath);
      const profileText = `(version 1)\n(deny default)\n(allow process-fork)\n` +
        `(allow process-exec ${executablePaths.map(path => `(literal ${escaped(path)})`).join(" ")})\n` +
        `(allow file-read* ${readRoots.map(path => `(subpath ${escaped(path)})`).join(" ")} (literal ${escaped(runnerPath)}) (literal ${escaped(node)}))\n` +
        `(allow file-write* (subpath ${escaped(requireSafePath(home))}) (literal "/dev/null"))\n` +
        `(deny network*)\n`;
      await writeFile(profile, profileText, { mode: 0o600 });
      const input = join(root, "input.json");
      const positivePath = join(root, "probe-positive.html");
      await writeFile(positivePath, "<!doctype html><title>isolation-live-canary</title>", { mode: 0o600 });
      await writeFile(input, JSON.stringify({ htmlPath, starterId: starter.id,
        playwrightPath: join(moduleRoot, "playwright"), positivePath }), { mode: 0o600 });
      let connections = 0;
      server = createServer(socket => { connections++; socket.destroy(); });
      await new Promise<void>((resolveReady, reject) => {
        server!.once("error", reject);
        server!.listen(0, "127.0.0.1", () => resolveReady());
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Probe listener unavailable");
      const probe = await launch(profile, home, input, "probe", secret, forbiddenWrite, address.port, browser, signal);
      if (!["secret", "write", "network", "child", "browserNetwork", "browserSecret",
        "browserLivenessBefore", "browserLivenessAfter"].every(key => probe[key] === true) ||
          connections !== 0 || existsSync(forbiddenWrite))
        throw new Error("OS isolation denial probes failed; candidate was not run");
      await new Promise<void>(resolveClose => server!.close(() => resolveClose()));
      server = undefined;
      if (signal.aborted) throw new Error("Verification cancelled before candidate execution");
      const result = await launch(profile, home, input, "journey", secret, forbiddenWrite, address.port, browser, signal);
      return { checks: [
        ...checks(BOUNDARY_IDS, "boundary", "passed", "Native OS denial probes passed before candidate execution; isolated process group and resource limits enforced."),
        ...runtimeNames.map(kind => ({
          id: `runtime:${kind}`, kind, status: result[kind === "starter-contract" ? "starterContract" : kind] === true ? "passed" as const : "failed" as const,
          message: `Trusted isolated starter ${kind} check ${result[kind === "starter-contract" ? "starterContract" : kind] === true ? "passed" : "failed"}. ${typeof result.error === "string" ? result.error.slice(0, 400) : ""}`,
        })),
        ...trustedStarterCriteria(context?.criteria ?? [], result),
      ] };
    } catch (error) {
      return blocked(error instanceof Error ? error.message.slice(0, 700) : "Native isolation failed");
    } finally {
      if (server) await new Promise<void>(resolveClose => server!.close(() => resolveClose()));
      if (root) await rm(root, { recursive: true, force: true });
      if (outside) await rm(outside, { recursive: true, force: true });
    }
  },
};