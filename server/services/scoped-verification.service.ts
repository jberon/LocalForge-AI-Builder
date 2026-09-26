import { createHash, randomUUID } from "node:crypto";
import ts from "typescript";
import { build, transform } from "esbuild";
import { existsSync, realpathSync } from "node:fs";
import { dirname, resolve, sep, posix } from "node:path";
import { storage } from "../storage";
import type { GeneratedFile, Project, ProductBrief } from "@shared/schema";
import { applyScopedPatch, localEndpoint, ScopedBuildError, workingDigest } from "./scoped-build.service";
import { briefDigest, hasCurrentBriefApproval } from "./product-brief.service";
import { BOUNDARY_IDS, nativeRuntimeAdapter } from "./scoped-native-adapter.service";
import type { ScopedBuild } from "./scoped-build.service";

type Check = { id: string; kind: string; status: "passed" | "failed" | "blocked" | "skipped"; message: string };
type RuntimeResult = { checks: Check[] };
export type VerificationAdapter = {
  /** Only a separately attested OS-isolated adapter may return checks here. */
  verify(files: GeneratedFile[], signal: AbortSignal, context?: {
    starter?: ScopedBuild["starter"];
    criteria: ProductBrief["criteria"];
  }): Promise<RuntimeResult>;
};
export type ExecutionCapability = { available: boolean; checks: Check[] };
export function preflightExecutionBoundary(): ExecutionCapability {
  // Capability is recomputed at each attempt, never inferred from the presence
  // of a launcher binary or a mocked socket. No host candidate execution here.
  const mac = process.platform === "darwin";
  const launcher = "/usr/bin/sandbox-exec";
  const present = mac && existsSync(launcher);
  return { available: false, checks: [
    { id: "boundary:launcher", kind: "isolation", status: "blocked",
      message: present ? `${launcher} exists; the native child+browser runner has not yet passed its controlled denial probes in this attempt.`
        : `No supported attested launcher (${process.platform}; macOS ${launcher} available: ${present}).` },
    ...BOUNDARY_IDS.filter(kind => kind !== "launcher")
      .map(kind => ({ id: `boundary:${kind}`, kind: "isolation", status: "blocked" as const,
        message: "Not verified with a controlled OS-enforced probe; generated code must not execute." })),
  ] };
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const locks = new Map<string, AbortController>();
const runtimeKinds = ["starter-contract", "persistence", "interaction", "responsive"];
export function normalizeRuntimeEvidence(reported: Check[], machineCriterionIds: string[]): Check[] {
  const required = new Set([...BOUNDARY_IDS.map(kind => `boundary:${kind}`),
    ...runtimeKinds.map(kind => `runtime:${kind}`), ...machineCriterionIds.map(id => `criterion:${id}`)]);
  if (!Array.isArray(reported) || new Set(reported.map(c => c.id)).size !== reported.length ||
      reported.some(c => !required.has(c.id) || !["passed", "failed", "blocked", "skipped"].includes(c.status) ||
        typeof c.message !== "string" || c.message.length > 1500))
    throw new ScopedBuildError("Execution adapter returned invalid check identities or statuses");
  const direct = reported.filter(c => c.id.startsWith("boundary:") || c.id.startsWith("runtime:"));
  return [...direct, ...[...BOUNDARY_IDS.map(kind => `boundary:${kind}`),
    ...runtimeKinds.map(kind => `runtime:${kind}`)].filter(id => !direct.some(c => c.id === id)).map(id => ({
      id, kind: id.split(":")[0], status: "blocked" as const, message: "Execution adapter omitted a required isolation or runtime check.",
    }))];
}

/**
 * No host execution is an acceptable fallback. Replit currently has no verified
 * outbound-deny, secret-free, resource-limited child+browser sandbox. Neither
 * Node socket interception nor a Docker command on PATH establishes one.
 * This explicit blocked fixture is used in synthetic lifecycle tests; the
 * production path selects the native adapter and still fails closed on Replit.
 */
export const blockedRuntimeAdapter: VerificationAdapter = {
  async verify() {
    const capability = preflightExecutionBoundary();
    return { checks: [...capability.checks, ...runtimeKinds.map(kind => ({
      id: `runtime:${kind}`, kind, status: "blocked" as const,
      message: "No attested isolated execution environment (disposable storage, scrubbed secrets, OS network deny, CPU/memory/time limits) is available. Generated code was not run.",
    }))] };
  },
};

function eligible(project: Project, runId: string) {
  const plan = project.plan;
  const run = plan?.scopedBuild;
  if (!plan?.brief || plan.status !== "approved" || !run || run.id !== runId || run.status !== "awaiting_verification" ||
      !run.steps.length || run.steps.some(s => s.status !== "completed") ||
      !hasCurrentBriefApproval(plan) || run.planId !== plan.id ||
      run.briefVersion !== plan.brief.version || run.briefDigest !== briefDigest(plan.brief) ||
      run.scopeDigest !== hash([plan.filePlan, plan.steps]) ||
      run.baseDigest !== workingDigest(project))
    throw new ScopedBuildError("Candidate, approved brief or working project changed. Restart the scoped build.");
  return { plan, run };
}

export async function staticChecks(files: GeneratedFile[]): Promise<Check[]> {
  const results: Check[] = [];
  const paths = new Set<string>();
  if (files.length > 100 || files.reduce((n, f) => n + Buffer.byteLength(f.content), 0) > 2_000_000)
    throw new ScopedBuildError("Candidate exceeds static verification resource budget");
  for (const file of files) {
    if (paths.has(file.path) || !/^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\)[a-zA-Z0-9_.\/-]+$/.test(file.path))
      throw new ScopedBuildError("Duplicate or unsafe candidate file");
    paths.add(file.path);
    if (!/\.[cm]?[jt]sx?$/.test(file.path)) continue;
    const loader = /\.tsx$/.test(file.path) ? "tsx" : /\.jsx$/.test(file.path) ? "jsx" : /\.ts$/.test(file.path) ? "ts" : "js";
    try {
      // This transforms source in-process without loading generated config,
      // packages, plugins, imports, or executing generated code.
      await transform(file.content, { loader, sourcefile: file.path });
      results.push({ id: `syntax:${file.path}`, kind: "compilation", status: "passed", message: "Parsed and transformed without executing code." });
    } catch (error) {
      results.push({ id: `syntax:${file.path}`, kind: "compilation", status: "failed", message: error instanceof Error ? error.message.slice(0, 1500) : "Compilation failed" });
    }
  }
  if (!results.length) results.push({ id: "syntax:none", kind: "compilation", status: "blocked", message: "No source files to compile." });
  // Fixed compiler options and virtual project files. No candidate tsconfig,
  // plugins, build scripts or module code is ever loaded/executed. TypeScript
  // reads only declarations/libraries from the server's installed packages.
  const sources = files.filter(f => /\.[cm]?[jt]sx?$/.test(f.path));
  if (sources.length) {
    const options: ts.CompilerOptions = { noEmit: true, allowJs: true, checkJs: true,
      jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022,
      skipLibCheck: true, types: [], strict: false, allowUmdGlobalAccess: true };
    const host = ts.createCompilerHost(options);
    const virtualRoot = "/__scoped_candidate__";
    const virtual = new Map(sources.map(f => [resolve(virtualRoot, f.path), f.content]));
    virtual.set(resolve(virtualRoot, "__trusted_preview_api__.d.ts"),
      "declare const ReactDOM: typeof import('react-dom/client'); interface Window { ReactDOM?: typeof import('react-dom/client'); React?: typeof import('react'); __LOCALFORGE_PREVIEW_STORE__?: { read(): Promise<string | null>; write(value: string): Promise<void> } }");
    const trustedRoots = [dirname(ts.getDefaultLibFilePath(options)),
      ...["@types/react", "@types/react-dom", "@types/prop-types", "@types/scheduler",
        "csstype", "react", "react-dom", "vite"].map(name => resolve(process.cwd(), "node_modules", name))]
      .filter(existsSync).map(path => realpathSync(path));
    const safePath = (path: string) => {
      if (virtual.has(path)) return true;
      if (!/\.d\.[cm]?ts$/.test(path) && !path.endsWith("/package.json")) return false;
      try {
        const real = realpathSync(path);
        return trustedRoots.some(root => real === root || real.startsWith(root + sep));
      } catch { return false; }
    };
    // Override every disk-facing compiler host method. In particular, imports,
    // triple-slash references and package resolution cannot read arbitrary host
    // source, configuration, private projects or project-supplied declarations.
    host.getSourceFile = (name, languageVersion, onError, shouldCreateNewSourceFile) =>
      virtual.has(name) ? ts.createSourceFile(name, virtual.get(name)!, languageVersion, true) :
        safePath(name) ? (() => {
          const text = host.readFile(name);
          return text === undefined ? undefined : ts.createSourceFile(name, text, languageVersion, true);
        })() : undefined;
    host.fileExists = name => virtual.has(name) || (safePath(name) && existsSync(name));
    host.readFile = name => virtual.get(name) ?? (safePath(name) ? ts.sys.readFile(name) : undefined);
    host.directoryExists = name => name === virtualRoot || name.startsWith(virtualRoot + sep) ||
      trustedRoots.some(root => root === name || root.startsWith(name + sep) || name.startsWith(root + sep));
    host.getDirectories = () => [];
    host.realpath = path => virtual.has(path) ? path : safePath(path) ? realpathSync(path) : path;
    host.resolveModuleNames = (names, containingFile) => names.map(name =>
      ts.resolveModuleName(name, name.startsWith(".") ? containingFile : `${process.cwd()}/src/__candidate__.tsx`,
        options, host).resolvedModule);
    const program = ts.createProgram([...virtual.keys()], options, host);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    results.push({ id: "semantic-types", kind: "types", status: diagnostics.length ? "failed" : "passed",
      message: diagnostics.length
        ? diagnostics.slice(0, 8).map(d => `${d.file?.fileName ?? "project"}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`).join("; ").slice(0, 1500)
        : "Fixed in-memory TypeScript semantic check passed; this does not demonstrate runtime safety." });
  }
  // Linked virtual compile checks local imports and undeclared externals. This
  // is not a deploy build: dependencies remain external and no config/plugins
  // supplied by the candidate are evaluated.
  const fileMap = new Map(files.map(f => [f.path, f.content]));
  let declared: Record<string, unknown> = {};
  try {
    const pkg = fileMap.get("package.json");
    if (pkg) {
      const parsed = JSON.parse(pkg);
      declared = { ...parsed.dependencies, ...parsed.devDependencies };
    }
    const linked = await build({
      entryPoints: sources.map(f => `/candidate/${f.path}`),
      bundle: true, write: false, platform: "browser", format: "esm", logLevel: "silent",
      outdir: "/output", jsx: "automatic", plugins: [{
        name: "virtual-candidate-only",
        setup(plugin) {
          plugin.onResolve({ filter: /.*/ }, args => {
            if (!args.path.startsWith(".") && !args.path.startsWith("/")) {
              const name = args.path.startsWith("@") ? args.path.split("/").slice(0, 2).join("/") : args.path.split("/")[0];
              return name in declared ? { path: args.path, external: true } : { errors: [{ text: `Undeclared dependency: ${name}` }] };
            }
            const logical = args.path.startsWith("/candidate/") ? args.path.slice("/candidate/".length)
              : posix.normalize(posix.join(args.importer.slice("/candidate/".length).split("/").slice(0, -1).join("/"), args.path));
            const found = [logical, ...[".js", ".jsx", ".ts", ".tsx", ".json", ".css", "/index.js", "/index.jsx", "/index.ts", "/index.tsx"].map(ext => logical + ext)]
              .find(path => fileMap.has(path));
            return found ? { path: `/candidate/${found}`, namespace: "candidate" }
              : { errors: [{ text: `Missing candidate dependency: ${args.path}` }] };
          });
          plugin.onLoad({ filter: /.*/, namespace: "candidate" }, args => {
            const path = args.path.slice("/candidate/".length);
            const loader = path.endsWith(".tsx") ? "tsx" : path.endsWith(".ts") ? "ts"
              : path.endsWith(".jsx") ? "jsx" : path.endsWith(".css") ? "css"
              : path.endsWith(".json") ? "json" : "js";
            return { contents: fileMap.get(path)!, loader };
          });
        },
      }],
    });
    results.push({ id: "linked-compile", kind: "compilation", status: linked.errors.length ? "failed" : "passed",
      message: "Virtual source imports linked; external packages were declared but not executed or built." });
  } catch (error) {
    results.push({ id: "linked-compile", kind: "compilation", status: "failed",
      message: error instanceof Error ? error.message.slice(0, 1500) : "Virtual linked compilation failed." });
  }
  return results;
}

function criterionChecks(project: Project, checks: Check[], reported: Check[]): Check[] {
  return project.plan!.brief!.criteria.map(c => ({
    id: `criterion:${c.id}`, kind: c.verification,
    status: c.verification === "manual" ? "blocked"
      : reported.find(x => x.id === `criterion:${c.id}`)?.status ?? (checks.some(x => x.status === "failed") ? "failed" : "blocked"),
    message: c.verification === "manual"
      ? "Requires independent human review; cannot be inferred from generated code."
      : reported.find(x => x.id === `criterion:${c.id}`)?.message ??
        "No trusted, isolated test exists for this specific outcome; syntax alone is not acceptance evidence.",
  }));
}

export async function verifyScopedCandidate(projectId: string, runId: string, adapter: VerificationAdapter = nativeRuntimeAdapter) {
  if (locks.has(runId)) throw new ScopedBuildError("Verification already running");
  const controller = new AbortController();
  locks.set(runId, controller);
  const ownerId = randomUUID();
  let candidateDigest = "";
  try {
    const project = await storage.withProjectTransaction(projectId, async store => {
      const current = await store.getProject(projectId);
      if (!current) throw new ScopedBuildError("Project not found", 404);
      const { plan, run } = eligible(current, runId);
      if (run.verification?.status === "running") throw new ScopedBuildError("Verification is already running or was interrupted; reload status.");
      candidateDigest = hash(run.candidateFiles);
      await store.updateProject(projectId, { plan: { ...plan, scopedBuild: { ...run, verification: {
        candidateDigest, briefDigest: run.briefDigest, baseDigest: run.baseDigest, checkedAt: Date.now(),
        checks: [{ id: "verification:pending", kind: "progress", status: "blocked", message: "Verification in progress; no passing evidence yet." }],
        status: "running", ownerId, leaseExpiresAt: Date.now() + 180_000,
        attempts: Object.values(run.repairAttempts ?? {}).reduce((a, b) => a + b, 0),
      } } } });
      return current;
    });
    const run = project.plan!.scopedBuild!;
    const checks = await staticChecks(run.candidateFiles);
    let reported: Check[] = [];
    if (controller.signal.aborted) throw new ScopedBuildError("Verification cancelled");
    if (checks.every(c => c.status !== "failed")) {
      // Never execute generated files through code-runner/local-project-builder:
      // those tools inherit the host environment and are not isolation adapters.
      reported = (await adapter.verify(run.candidateFiles, controller.signal, {
        starter: run.starter, criteria: project.plan!.brief!.criteria,
      })).checks;
      // Reject duplicate/unknown evidence; the adapter's criterion assertions
      // are normalized below, never trusted as arbitrary extra "passing" rows.
      checks.push(...normalizeRuntimeEvidence(reported,
        project.plan!.brief!.criteria.filter(c => c.verification === "machine").map(c => c.id)));
    } else {
      checks.push(...runtimeKinds.map(kind => ({
        id: `runtime:${kind}`, kind, status: "skipped" as const, message: "Compilation failed; runtime not attempted.",
      })));
    }
    for (const kind of runtimeKinds) {
      if (!checks.some(c => c.id === `runtime:${kind}`))
        checks.push({ id: `runtime:${kind}`, kind, status: "blocked", message: "Execution adapter omitted a required check." });
    }
    for (const kind of BOUNDARY_IDS) {
      if (!checks.some(c => c.id === `boundary:${kind}`))
        checks.push({ id: `boundary:${kind}`, kind: "isolation", status: "blocked", message: "No execution-boundary preflight was performed." });
    }
    checks.push(...criterionChecks(project, checks, reported));
    if (controller.signal.aborted) throw new ScopedBuildError("Verification cancelled");
    const result = await storage.withProjectTransaction(projectId, async store => {
      if (controller.signal.aborted) throw new ScopedBuildError("Verification cancelled");
      const current = await store.getProject(projectId);
      if (!current) throw new ScopedBuildError("Project not found", 404);
      const { plan, run: active } = eligible(current, runId);
      if (active.verification?.status !== "running" || active.verification.ownerId !== ownerId ||
          !active.verification.leaseExpiresAt || active.verification.leaseExpiresAt < Date.now() ||
          hash(active.candidateFiles) !== candidateDigest)
        throw new ScopedBuildError("Candidate changed during verification");
      if (controller.signal.aborted) throw new ScopedBuildError("Verification cancelled");
      const status = checks.some(c => c.status === "failed") ? "failed" : checks.some(c => c.status !== "passed") ? "blocked" : "passed";
      const verification = {
        candidateDigest, briefDigest: active.briefDigest, baseDigest: active.baseDigest,
        checkedAt: Date.now(), checks, status: status as "failed" | "blocked" | "passed",
        attempts: Object.values(active.repairAttempts ?? {}).reduce((a, b) => a + b, 0),
      };
      await store.updateProject(projectId, { plan: { ...plan, scopedBuild: { ...active, verification } } });
      return verification;
    });
    locks.delete(runId);
    return result;
  } catch (error) {
    if (candidateDigest) {
      await storage.withProjectTransaction(projectId, async store => {
        const project = await store.getProject(projectId);
        const run = project?.plan?.scopedBuild;
        if (run?.id === runId && run.verification?.status === "running" && run.verification.ownerId === ownerId &&
            hash(run.candidateFiles) === candidateDigest) {
          const verification = { ...run.verification, status: "blocked" as const,
            checkedAt: Date.now(), checks: [{ id: "verification:interrupted", kind: "progress",
              status: "blocked" as const, message: error instanceof Error ? error.message.slice(0, 1000) : "Verification interrupted" }] };
          await store.updateProject(projectId, { plan: { ...project!.plan!, scopedBuild: { ...run, verification } } });
        }
      });
    }
    throw error;
  } finally { locks.delete(runId); }
}

export async function interruptStaleVerification(projectId: string): Promise<void> {
  await storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    const run = project?.plan?.scopedBuild;
    if (run?.verification?.status !== "running" || locks.has(run.id) ||
        (run.verification.leaseExpiresAt ?? 0) > Date.now()) return;
    await store.updateProject(projectId, { plan: { ...project!.plan!, scopedBuild: { ...run,
      verification: { ...run.verification, status: "blocked", checks: [{
        id: "verification:interrupted", kind: "progress", status: "blocked",
        message: "Verification was interrupted (server restart). Run all checks again.",
      }] },
    } } });
  });
}

export function cancelScopedVerification(runId: string): boolean {
  const controller = locks.get(runId);
  if (!controller) return false;
  controller.abort();
  return true;
}

export async function promoteScopedCandidate(projectId: string, runId: string, candidateDigest: string) {
  if (locks.has(runId)) throw new ScopedBuildError("Verification still running");
  return storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    if (!project) throw new ScopedBuildError("Project not found", 404);
    const { plan, run } = eligible(project, runId);
    const evidence = run.verification;
    const requiredIds = ["linked-compile", "semantic-types", ...BOUNDARY_IDS.map(kind => `boundary:${kind}`),
      ...run.candidateFiles.filter(f => /\.[cm]?[jt]sx?$/.test(f.path)).map(f => `syntax:${f.path}`),
      ...runtimeKinds.map(kind => `runtime:${kind}`),
      ...plan.brief!.criteria.map(c => `criterion:${c.id}`)];
    if (!evidence || evidence.promotedVersionId || evidence.status !== "passed" || evidence.checks.some(c => c.status !== "passed") ||
        !requiredIds.every(id => evidence.checks.some(c => c.id === id)) ||
        new Set(evidence.checks.map(c => c.id)).size !== evidence.checks.length ||
        evidence.candidateDigest !== candidateDigest ||
        evidence.candidateDigest !== hash(run.candidateFiles) ||
        evidence.baseDigest !== run.baseDigest || evidence.briefDigest !== run.briefDigest)
      throw new ScopedBuildError("Exact candidate has not passed all required checks; nothing was promoted.");
    const before = await store.createVersion(projectId, `Before verified build ${run.id.slice(0, 8)}`, "Recovery checkpoint");
    if (!before) throw new ScopedBuildError("Could not create a recovery checkpoint");
    // One canonical version transaction captures preimage, mutation and postimage.
    const updated = { ...run, verification: { ...evidence, preVersionId: before.id } };
    const generatedCode = run.candidateFiles.find(f => f.path === (run.starter?.entryPath || "src/App.jsx"))?.content ?? project.generatedCode;
    await store.updateProject(projectId, {
      generatedFiles: run.candidateFiles, generatedCode,
      plan: { ...plan, status: "completed" as const, scopedBuild: updated },
    });
    const after = await store.createVersion(projectId, `Verified build ${run.id.slice(0, 8)}`, `Candidate ${candidateDigest}`);
    if (!after) throw new ScopedBuildError("Could not create the promoted version");
    const promotedWorkingDigest = workingDigest({
      ...project, generatedFiles: run.candidateFiles, generatedCode,
    });
    await store.updateProject(projectId, { plan: { ...plan, status: "completed" as const,
      scopedBuild: { ...updated, verification: { ...updated.verification, promotedVersionId: after.id, promotedWorkingDigest } } } });
    return { preVersionId: before.id, promotedVersionId: after.id, workingDigest: promotedWorkingDigest };
  });
}

export async function recoverScopedBuild(projectId: string, runId: string, expectedWorkingDigest: string) {
  return storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    const evidence = project?.plan?.scopedBuild?.verification;
    if (!project || project.plan?.scopedBuild?.id !== runId || !evidence?.preVersionId ||
        workingDigest(project) !== expectedWorkingDigest ||
        evidence.promotedVersionId === undefined || evidence.promotedWorkingDigest !== expectedWorkingDigest ||
        hash(project.generatedFiles) !== evidence.candidateDigest)
      throw new ScopedBuildError("Working project changed or no verified recovery checkpoint; restore refused.");
    const restored = await store.restoreVersion(projectId, evidence.preVersionId);
    if (!restored) throw new ScopedBuildError("Recovery checkpoint unavailable");
    return restored;
  });
}

export async function repairScopedCandidate(
  projectId: string, runId: string, stepId: string,
  complete?: (prompt: string, signal: AbortSignal) => Promise<string>,
) {
  if (locks.has(runId)) throw new ScopedBuildError("Verification/repair already running");
  const controller = new AbortController();
  locks.set(runId, controller);
  try {
    const snapshot = await storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      if (!project) throw new ScopedBuildError("Project not found", 404);
      const { plan, run } = eligible(project, runId);
      if (!run.verification || !run.verification.checks.some(c => c.status === "failed"))
        throw new ScopedBuildError("Only diagnosed failures can be repaired");
      const step = run.steps.find(s => s.id === stepId && s.status === "completed");
      if (!step) throw new ScopedBuildError("Choose a completed scoped step");
      const relevant = run.verification.checks.filter(c => c.status === "failed" &&
        (c.id === `syntax:${step.allowedFiles[0]}` || c.id === `type:${step.allowedFiles[0]}` ||
         c.id === "semantic-types" || (step.allowedFiles.includes(run.starter?.entryPath ?? "") && c.id.startsWith("runtime:")) ||
         step.requirementIds.some(id => c.id === `criterion:${id}`)));
      if (!relevant.length) throw new ScopedBuildError("No failed diagnostic applies to this step");
      const attempts = run.repairAttempts?.[stepId] ?? 0;
      if (attempts >= 2) throw new ScopedBuildError("Two repair attempts exhausted. Review diagnostics and revise the brief.");
      const changed = { ...run, repairAttempts: { ...run.repairAttempts, [stepId]: attempts + 1 } };
      await store.updateProject(projectId, { plan: { ...plan, scopedBuild: changed } });
      return { run: changed, step, checks: relevant, brief: plan.brief, approvedPlan: {
        summary: plan.summary, architecture: plan.architecture, assumptions: plan.assumptions,
        dataModel: plan.dataModel, filePlan: plan.filePlan, steps: plan.steps,
      } };
    });
    const file = snapshot.run.candidateFiles.find(f => f.path === snapshot.step.allowedFiles[0]);
    if (!file) throw new ScopedBuildError("Repair file missing");
    const prompt = JSON.stringify({
      task: "Fix ONLY this diagnosed failure in the allowed file",
      diagnostics: snapshot.checks, criterionIds: snapshot.step.requirementIds,
      approvedBrief: snapshot.brief, approvedPlan: snapshot.approvedPlan,
      allowedFile: file.path, content: file.content,
      instruction: 'Return JSON {"path":"...","find":"exact unique existing text","replace":"..."} only.',
    });
    if (Buffer.byteLength(prompt) + snapshot.run.maxOutputTokens * 4 + 350 > snapshot.run.maxContextTokens)
      throw new ScopedBuildError("Repair context exceeds model budget; no code was changed.");
    const timeout = AbortSignal.timeout(45000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    const response = complete ? await complete(prompt, signal) : await (async () => {
      const endpoint = localEndpoint(snapshot.run.endpoint);
      const reply = await fetch(`${endpoint}/chat/completions`, {
        method: "POST", redirect: "error", signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: snapshot.run.model, max_tokens: snapshot.run.maxOutputTokens,
          stream: false, messages: [{ role: "user", content: prompt }] }),
      });
      if (!reply.ok) throw new ScopedBuildError(`Local repair model returned ${reply.status}`);
      const reader = reply.body?.getReader();
      if (!reader) throw new ScopedBuildError("Repair model returned no response");
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > snapshot.run.maxOutputTokens * 12) {
            await reader.cancel();
            throw new ScopedBuildError("Repair response exceeded budget");
          }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      const text = Buffer.concat(chunks).toString("utf8");
      const content = JSON.parse(text)?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new ScopedBuildError("Repair model returned no content");
      return content;
    })();
    if (signal.aborted || response.length > snapshot.run.maxOutputTokens * 4)
      throw new ScopedBuildError("Repair was cancelled or exceeded budget");
    let patch: unknown;
    try { patch = JSON.parse(response); } catch { throw new ScopedBuildError("Repair response must be JSON"); }
    if (!patch || typeof patch !== "object" || Object.keys(patch).sort().join(",") !== "find,path,replace")
      throw new ScopedBuildError("Repair must return only a scoped patch");
    const { path, find, replace } = patch as Record<string, unknown>;
    if (path !== file.path || typeof find !== "string" || typeof replace !== "string" || find.length > 3500 || replace.length > 3500)
      throw new ScopedBuildError("Repair attempted an out-of-scope change");
    const content = applyScopedPatch(path, find, replace, file.content, snapshot.run.candidateFiles);
    await storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      if (!project) throw new ScopedBuildError("Project not found", 404);
      const { plan, run } = eligible(project, runId);
      if (signal.aborted || hash(run.candidateFiles) !== hash(snapshot.run.candidateFiles) ||
          run.repairAttempts?.[stepId] !== snapshot.run.repairAttempts?.[stepId]) throw new ScopedBuildError("Candidate changed; repair discarded");
      await store.updateProject(projectId, { plan: { ...plan, scopedBuild: { ...run,
        candidateFiles: run.candidateFiles.map(f => f.path === file.path ? { ...f, content } : f),
        verification: undefined,
      } } });
    });
    locks.delete(runId);
    return verifyScopedCandidate(projectId, runId);
  } finally { locks.delete(runId); }
}