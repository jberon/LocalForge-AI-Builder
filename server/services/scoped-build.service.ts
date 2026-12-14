import { createHash, randomUUID } from "node:crypto";
import { posix } from "node:path";
import { z } from "zod";
import ts from "typescript";
import { type GeneratedFile, type Plan, type Project, scopedBuildSchema } from "@shared/schema";
import { storage } from "../storage";
import { assembleProvenStarter, getProvenStarter, type StarterId } from "./proven-starters.service";
import { briefDigest, hasCurrentBriefApproval } from "./product-brief.service";
import { contextBudgetService } from "./context-budget.service";
import { promptDecomposerService } from "./prompt-decomposer.service";
import { normalizeLocalEndpoint } from "../lib/constants";

export type ScopedBuild = z.infer<typeof scopedBuildSchema>;
export class ScopedBuildError extends Error {
  constructor(message: string, public readonly status = 409) { super(message); }
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const workingDigest = (project: Project) => digest([project.generatedCode ?? null, project.generatedFiles ?? null]);
// UTF-8 bytes bound the encoded input conservatively, including non-ASCII input.
const tokens = (s: string) => Buffer.byteLength(s, "utf8");
const fileName = (s: string) => /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\)[a-zA-Z0-9_.\/-]+$/.test(s)
  && !s.split("/").includes(".") && !s.startsWith("node_modules/");
const patchSchema = z.object({ path: z.string(), find: z.string().min(1).max(3500), replace: z.string().max(3500) }).strict();
const createSchema = z.object({ path: z.string(), content: z.string().min(1).max(6000) }).strict();
const locks = new Map<string, AbortController>();

export function localEndpoint(raw: string): string {
  let url: URL;
  try { url = new URL(raw); } catch { throw new ScopedBuildError("Choose a loopback local model endpoint", 400); }
  if (url.protocol !== "http:" || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)
      || url.username || url.password || url.search || url.hash)
    throw new ScopedBuildError("Reliable builds only send context to a loopback HTTP model. Cloud endpoints are not allowed.", 400);
  // Canonicalize localhost to a literal IP: DNS cannot silently resolve elsewhere.
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return normalizeLocalEndpoint(url.href);
}

function sourceAnalysis(path: string, content: string) {
  const kind = /\.tsx?$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const source = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true, kind);
  const imported: string[] = [];
  const exported: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const module = node.moduleSpecifier;
      if (module && ts.isStringLiteral(module)) imported.push(module.text);
      if (ts.isImportDeclaration(node)) exported.push(`import:${node.getText(source)}`);
    }
    if (ts.isImportEqualsDeclaration(node)) throw new ScopedBuildError("Unsupported import assignment");
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      if (node.arguments.length !== 1 || !ts.isStringLiteral(node.arguments[0]))
        throw new ScopedBuildError("Computed module imports are not allowed");
      imported.push(node.arguments[0].text);
    }
    if (ts.isExportAssignment(node)) exported.push(`export:${node.getText(source)}`);
    if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(node)) {
        exported.push(`variables:${node.declarationList.declarations.map(d => `${d.name.getText(source)}:${d.type?.getText(source) ?? ""}`).join(",")}`);
      } else if (ts.isFunctionDeclaration(node)) {
        exported.push(`function:${node.name?.text}:${node.parameters.map(p => p.getText(source)).join(",")}:${node.type?.getText(source) ?? ""}`);
      } else if (!ts.isExportDeclaration(node)) exported.push(`export:${node.getText(source)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { imported, exported, source };
}

export function checkCandidate(path: string, content: string, allowed: string[], files: GeneratedFile[]): void {
  if (!fileName(path) || !/\.[cm]?[jt]sx?$/.test(path) || !allowed.includes(path))
    throw new ScopedBuildError("Model returned an out-of-scope or unsafe source file path");
  if (content.includes("\0")) throw new ScopedBuildError("Model output contains invalid binary content");
  const pkg = files.find(f => f.path === "package.json");
  let deps: Record<string, unknown> = {};
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg.content);
      deps = { ...parsed.dependencies, ...parsed.devDependencies };
    } catch { throw new ScopedBuildError("Candidate package metadata is malformed"); }
  }
  const names = new Set(files.map(f => f.path));
  names.add(path);
  const before = files.find(f => f.path === path);
  const previous = before ? sourceAnalysis(path, before.content) : null;
  const after = sourceAnalysis(path, content);
  for (const spec of after.imported) {
    if (/^(https?:|data:|\/\/)/i.test(spec)) throw new ScopedBuildError(`External import rejected: ${spec}`);
    if (spec.startsWith(".")) {
      const parts = [...path.split("/").slice(0, -1), ...spec.split("/")];
      const normalized: string[] = [];
      for (const p of parts) {
        if (p === "..") {
          if (!normalized.length) throw new ScopedBuildError(`Import escapes project root: ${spec}`);
          normalized.pop();
        } else if (p !== ".") normalized.push(p);
      }
      const target = normalized.join("/");
      if (!fileName(target) || ![target, `${target}.js`, `${target}.jsx`, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`, `${target}/index.jsx`].some(n => names.has(n)))
        throw new ScopedBuildError(`Missing or unsafe local dependency: ${spec}`);
    } else {
      const packageName = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
      if (!(packageName in deps) && !(previous?.imported.includes(spec) && !pkg))
        throw new ScopedBuildError(`Undeclared dependency: ${packageName}`);
    }
  }
  if (previous && previous.exported.some(signature => !after.exported.includes(signature)))
    throw new ScopedBuildError("Existing imported/exported interface changed; revise the approved interface first");
}

export function applyScopedPatch(path: string, find: string, replace: string, visibleExcerpt: string, files: GeneratedFile[]): string {
  const old = files.find(f => f.path === path);
  if (!old || !visibleExcerpt.includes(find) || old.content.split(find).length !== 2)
    throw new ScopedBuildError("Patch must uniquely match the provided file excerpt.");
  const content = old.content.replace(find, replace);
  if (content === old.content) throw new ScopedBuildError("Patch did not change the file");
  checkCandidate(path, content, [path], files);
  return content;
}

export function selectRelevantExcerpt(content: string, description: string, byteBudget: number): string {
  if (tokens(content) <= byteBudget) return content;
  const terms = description.toLowerCase().match(/[a-z][a-z0-9]{2,}/g)?.filter(w =>
    !["build", "make", "with", "from", "this", "that", "implement", "create", "change", "update", "records"].includes(w)) ?? [];
  const match = terms.map(term => new RegExp(`\\b${term}\\b`, "i").exec(content)?.index ?? -1).find(n => n >= 0)
    ?? terms.map(term => content.toLowerCase().indexOf(term)).find(n => n >= 0);
  if (match === undefined || byteBudget < 100)
    throw new ScopedBuildError("No relevant source region fits this step. Select a smaller file or revise its scope.");
  const radius = Math.floor(byteBudget / 4);
  let start = Math.max(0, match - radius);
  let end = Math.min(content.length, match + radius);
  // Deliberate selection of a relevant region, not an accidental prefix cut.
  // Full approved requirements/imported interfaces are never trimmed.
  while (tokens(content.slice(start, end)) > byteBudget && end > match) end--;
  if (tokens(content.slice(start, end)) > byteBudget) throw new ScopedBuildError("Relevant source region exceeds context budget");
  return content.slice(start, end);
}

function requireCurrent(project: Project, run: ScopedBuild): Plan {
  const plan = project.plan;
  if (!plan?.brief || plan.id !== run.planId || !hasCurrentBriefApproval(plan) ||
    briefDigest(plan.brief) !== run.briefDigest || plan.brief.version !== run.briefVersion ||
    digest([plan.filePlan, plan.steps]) !== run.scopeDigest ||
    workingDigest(project) !== run.baseDigest || plan.scopedBuild?.id !== run.id)
    throw new ScopedBuildError("Approved brief or working project changed; start a new scoped build.");
  return plan;
}

type BuildInput = { starterId?: StarterId; starterEntryPath?: string; endpoint: string; model: string; maxContextTokens: number;
  mappings?: { stepId: string; file: string; criteria: string[] }[] };
export function makeManifest(project: Project, input: BuildInput): ScopedBuild {
  const plan = project.plan;
  if (!plan?.brief || !hasCurrentBriefApproval(plan) || plan.status !== "approved")
    throw new ScopedBuildError("Approve the current product brief before starting a reliable build.");
  if (!input.model.trim()) throw new ScopedBuildError("Choose a local builder model", 400);
  const endpoint = localEndpoint(input.endpoint);
  const maxContextTokens = Math.min(input.maxContextTokens, contextBudgetService.getModelContextLimit(input.model));
  if (maxContextTokens < 2048 || maxContextTokens > 32768) throw new ScopedBuildError("Context budget must be between 2048 and 32768 tokens", 400);
  const starter = input.starterId ? getProvenStarter(input.starterId) : undefined;
  if (input.starterId && !starter) throw new ScopedBuildError("Unknown starter", 400);
  if (starter && (project.generatedCode || project.generatedFiles?.length))
    throw new ScopedBuildError("Starter assembly requires an empty project; existing code is never overwritten.");
  const approvedFiles = plan.filePlan?.map(f => f.path) ?? [];
  if (approvedFiles.some(path => !fileName(path) || !/\.[cm]?[jt]sx?$/.test(path)) ||
    new Set(approvedFiles).size !== approvedFiles.length)
    throw new ScopedBuildError("Approved file plan has an unsafe, unsupported or duplicate source path.");
  const assembly = starter ? assembleProvenStarter(starter.id, randomUUID()) : undefined;
  if (!starter && input.starterEntryPath) throw new ScopedBuildError("Starter entry mapping requires a starter.");
  const entryPath = starter && (input.starterEntryPath ??
    (approvedFiles.includes("src/App.jsx") ? "src/App.jsx" : undefined));
  if (starter && (!entryPath || !approvedFiles.includes(entryPath)))
    throw new ScopedBuildError("Choose the approved path that will contain the starter app entry.");
  if (assembly && entryPath !== "src/App.jsx") {
    if (assembly.files.some(f => f.path === entryPath))
      throw new ScopedBuildError("Starter entry conflicts with another starter file.");
    const app = assembly.files.find(f => f.path === "src/App.jsx")!;
    app.path = entryPath!;
    const main = assembly.files.find(f => f.path === "src/main.jsx")!;
    const relative = posix.relative("src", entryPath!);
    main.content = main.content.replace('import("./App.jsx")', `import(${JSON.stringify(relative.startsWith(".") ? relative : `./${relative}`)})`);
    if (main.content.includes('import("./App.jsx")'))
      throw new ScopedBuildError("Starter app entry could not be assembled.");
  }
  const files = assembly?.files ?? (project.generatedFiles?.length ? project.generatedFiles : project.generatedCode
    ? [{ path: "src/App.jsx", content: project.generatedCode }] : []);
  if (!files.length) throw new ScopedBuildError("Select a tested starter or start with existing project files.");
  if (files.length > 100 || files.some(f => !fileName(f.path)) || new Set(files.map(f => f.path)).size !== files.length)
    throw new ScopedBuildError("Working project contains unsafe or duplicate file paths.");
  // Approved file-plan paths can be created later, but never inferred from a model response.
  const allowed = approvedFiles;
  const target = allowed.length ? allowed : ["src/App.jsx"].filter(path => files.some(f => f.path === path));
  if (!target.length) throw new ScopedBuildError("Approved file plan has no source file to build.");
  // The existing decomposer informs the budget/categorization, but cannot
  // override an approved plan's exact scope or create competing plan steps.
  const decomposition = promptDecomposerService.analyzeComplexity(plan.summary);
  if (decomposition.featureCount > 16) throw new ScopedBuildError("Too many decomposed features for one scoped run");
  const maxOutputTokens = Math.min(2048, Math.floor(maxContextTokens / 4));
  if (input.mappings && (input.mappings.length !== plan.steps.length || new Set(input.mappings.map(m => m.stepId)).size !== plan.steps.length))
    throw new ScopedBuildError("Map every approved step to a file and acceptance criterion.");
  const steps = plan.steps.map((s, i) => {
    const chosen = input.mappings?.find(m => m.stepId === s.id);
    if ((!chosen && (target.length !== 1 || plan.brief!.criteria.length !== 1)) ||
      (chosen && (!target.includes(chosen.file) || !chosen.criteria.length ||
        chosen.criteria.some(id => !plan.brief!.criteria.some(c => c.id === id)))))
      throw new ScopedBuildError(`Select an approved file and acceptance criterion for step ${s.title}.`);
    return {
      id: s.id, title: s.title, description: s.description,
      requirementIds: chosen?.criteria ?? [plan.brief!.criteria[0].id],
      allowedFiles: [chosen?.file ?? target[0]],
      dependencies: i ? [plan.steps[i - 1].id] : [],
      contextTokens: 0, status: "pending" as const,
    };
  });
  if (plan.brief.criteria.some(c => !steps.some(s => s.requirementIds.includes(c.id))))
    throw new ScopedBuildError("Every approved acceptance criterion must map to a step.");
  if (target.some(path => !files.some(f => f.path === path) && !steps.some(s => s.allowedFiles.includes(path))))
    throw new ScopedBuildError("Every new approved file needs a mapped creation step.");
  if (!steps.length || steps.length > 16 || new Set(steps.map(s => s.id)).size !== steps.length)
    throw new ScopedBuildError("Approved plan needs 1–16 distinct, bounded build steps.");
  // Source imports cannot point at a future file. Stable topological ordering
  // honors approved filePlan dependencies while retaining the original order otherwise.
  const ordered: typeof steps = [];
  const remaining = [...steps];
  while (remaining.length) {
    const next = remaining.find(step => {
      const file = step.allowedFiles[0];
      const required = plan.filePlan?.find(f => f.path === file)?.dependencies ?? [];
      if (required.some(dep => !target.includes(dep) && !files.some(f => f.path === dep)))
        throw new ScopedBuildError(`Approved file dependency is not staged: ${required.join(", ")}`);
      return required.every(dep => files.some(f => f.path === dep) || ordered.some(s => s.allowedFiles.includes(dep)) || dep === file);
    });
    if (!next) throw new ScopedBuildError("Approved file dependencies form a cycle or cannot be built in order.");
    ordered.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  // Serialize all steps in the resulting order. No step references a future step.
  ordered.forEach((step, i) => { step.dependencies = i ? [ordered[i - 1].id] : []; });
  const run: ScopedBuild = {
    schemaVersion: 1, id: randomUUID(), planId: plan.id, briefVersion: plan.brief.version,
    briefDigest: briefDigest(plan.brief), scopeDigest: digest([plan.filePlan, plan.steps]),
    baseDigest: workingDigest(project),
    ...(starter ? { starter: { id: starter.id, version: starter.version, releaseSha256: starter.releaseSha256, entryPath: entryPath! } } : {}),
    endpoint, model: input.model.trim(), maxContextTokens, maxOutputTokens,
    createdAt: Date.now(), status: "ready", candidateFiles: files.map(f => ({ ...f })), steps: ordered,
  };
  // Reject an oversized non-editable baseline rather than silently dropping contract context.
  if (tokens(JSON.stringify({ brief: plan.brief, steps, starter: run.starter })) + maxOutputTokens + 350 > maxContextTokens)
    throw new ScopedBuildError("Approved requirements exceed this model's context window; simplify the brief or choose a larger local model.");
  return run;
}

export async function beginScopedBuild(projectId: string, input: BuildInput) {
  return storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    if (!project) throw new ScopedBuildError("Project not found", 404);
    if (project.plan?.scopedBuild && !["cancelled", "failed", "awaiting_verification"].includes(project.plan.scopedBuild.status))
      throw new ScopedBuildError("A scoped build is already underway.");
    const run = makeManifest(project, input);
    await store.updateProject(projectId, { plan: { ...project.plan!, scopedBuild: run } });
    return run;
  });
}

export async function getScopedBuild(projectId: string) {
  const project = await storage.getProject(projectId);
  if (!project) throw new ScopedBuildError("Project not found", 404);
  const run = project.plan?.scopedBuild;
  if (run?.status === "running") {
    return storage.withProjectTransaction(projectId, async store => {
      const latest = await store.getProject(projectId);
      const active = latest?.plan?.scopedBuild;
      if (!active) return null;
      if (active.status === "running" && !locks.has(active.id)) {
        const paused = { ...active, status: "paused" as const, steps: active.steps.map(s => ({ ...s, status: s.status === "running" ? "pending" as const : s.status })) };
        await store.updateProject(projectId, { plan: { ...latest!.plan!, scopedBuild: paused } });
        return paused;
      }
      return active;
    });
  }
  return run ?? null;
}

export async function cancelScopedBuild(projectId: string, runId: string) {
  // Only abort a run that belongs to this project.
  const owner = await storage.getProject(projectId);
  if (owner?.plan?.scopedBuild?.id === runId) locks.get(runId)?.abort();
  return storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    if (!project?.plan?.scopedBuild || project.plan.scopedBuild.id !== runId) throw new ScopedBuildError("Build not found");
    const run = project.plan.scopedBuild;
    if (run.status === "awaiting_verification") throw new ScopedBuildError("Candidate is already awaiting verification");
    const changed = { ...run, status: "cancelled" as const };
    await store.updateProject(projectId, { plan: { ...project.plan, scopedBuild: changed } });
    return changed;
  });
}

export async function retryScopedBuild(projectId: string, runId: string) {
  return storage.withProjectTransaction(projectId, async store => {
    const project = await store.getProject(projectId);
    const run = project?.plan?.scopedBuild;
    if (!project || !run || run.id !== runId || run.status !== "failed") throw new ScopedBuildError("No failed build to resume");
    requireCurrent(project, run);
    const changed: ScopedBuild = { ...run, status: "paused", error: undefined,
      steps: run.steps.map(s => s.status === "failed" ? { ...s, status: "pending", error: undefined } : s) };
    await store.updateProject(projectId, { plan: { ...project.plan!, scopedBuild: changed } });
    return changed;
  });
}

export async function executeScopedStep(projectId: string, runId: string, complete?: (prompt: string, signal: AbortSignal, run: ScopedBuild) => Promise<string>) {
  const controller = new AbortController();
  if (locks.has(runId)) throw new ScopedBuildError("Step already running");
  locks.set(runId, controller);
  let index = -1;
  try {
    const { run, prompt, excerpt, creating } = await storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      if (!project?.plan?.scopedBuild || project.plan.scopedBuild.id !== runId) throw new ScopedBuildError("Build not found");
      const run = project.plan.scopedBuild;
      const plan = requireCurrent(project, run);
      if (!["ready", "paused"].includes(run.status)) throw new ScopedBuildError("Build cannot advance in its current state");
      index = run.steps.findIndex(s => s.status === "pending");
      if (index < 0) throw new ScopedBuildError("No remaining steps");
      const step = run.steps[index];
      if (!step.dependencies.every(id => run.steps.some(s => s.id === id && s.status === "completed")))
        throw new ScopedBuildError("Step dependencies have not completed");
      const path = step.allowedFiles[0];
      const current = run.candidateFiles.find(f => f.path === path);
      if (!current && !plan.filePlan?.some(f => f.path === path))
        throw new ScopedBuildError("Cannot create a file outside the approved file plan");
      const source = current ? sourceAnalysis(path, current.content) : { imported: [], exported: [] };
      const core = {
        task: step.title, description: step.description, requirementIds: step.requirementIds,
        approvedBrief: plan.brief, approvedPlan: {
          summary: plan.summary, architecture: plan.architecture, assumptions: plan.assumptions,
          dataModel: plan.dataModel, risks: plan.risks, filePlan: plan.filePlan,
        }, interfaces: source.exported, imports: source.imported,
        dependencies: step.dependencies, starter: run.starter, allowedFile: path,
        operation: current ? "patch_existing" : "create_approved",
        instruction: current
          ? "Make ONE small edit within visibleExcerpt. Return ONLY JSON {\"path\":allowedFile,\"find\":exactUniqueTextFromVisibleExcerpt,\"replace\":newText}. Do not change other files. If the relevant code is not visible, stop instead of guessing."
          : "Create ONLY the missing approved allowedFile. Return ONLY JSON {\"path\":allowedFile,\"content\":fullNewSource}. Do not modify existing files; imports must refer only to already staged files or declared dependencies.",
      };
      const overhead = tokens(JSON.stringify({ ...core, visibleExcerpt: "" })) + run.maxOutputTokens + 350;
      if (overhead >= run.maxContextTokens)
        throw new ScopedBuildError(`Step ${step.id} approved contract/interfaces exceed context budget; no requirements were omitted.`);
      const excerpt = current ? selectRelevantExcerpt(current.content, `${step.title} ${step.description}`, run.maxContextTokens - overhead) : "";
      const prompt = JSON.stringify({ ...core, visibleExcerpt: excerpt,
        excerptRange: !current ? "new approved file; no existing content" :
          excerpt.length === current.content.length ? "entire file" : "relevant portion of a larger file; edits outside this region are rejected" });
      const cost = tokens(prompt) + run.maxOutputTokens + 350;
      if (cost > run.maxContextTokens) throw new ScopedBuildError(`Step ${step.id} exceeds context budget (${cost}/${run.maxContextTokens}); no requirements were omitted.`);
      const changed: ScopedBuild = { ...run, status: "running", steps: run.steps.map((s, i) => i === index ? { ...s, status: "running", contextTokens: cost } : s) };
      await store.updateProject(projectId, { plan: { ...plan, scopedBuild: changed } });
      return { run: changed, prompt, excerpt, creating: !current };
    });
    const response = complete ? await complete(prompt, controller.signal, run) : await completeLocal(prompt, controller.signal, run);
    if (tokens(response) > run.maxOutputTokens) throw new ScopedBuildError("Model exceeded output budget");
    let decoded: unknown;
    try { decoded = JSON.parse(response); } catch { throw new ScopedBuildError("Model did not return the required single-file JSON"); }
    const parsed = creating ? createSchema.safeParse(decoded) : patchSchema.safeParse(decoded);
    if (!parsed.success) throw new ScopedBuildError("Model returned files outside the single-file response contract");
    const step = run.steps[index];
    if (!step.allowedFiles.includes(parsed.data.path)) throw new ScopedBuildError("Model edited an out-of-scope file");
    if (creating && run.candidateFiles.some(f => f.path === parsed.data.path))
      throw new ScopedBuildError("Creation path is not a missing, approved file");
    const content = "content" in parsed.data ? parsed.data.content :
      applyScopedPatch(parsed.data.path, parsed.data.find, parsed.data.replace, excerpt, run.candidateFiles);
    if (creating) checkCandidate(parsed.data.path, content, step.allowedFiles, run.candidateFiles);
    return storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      const active = project?.plan?.scopedBuild;
      if (!project || !active || active.id !== runId || active.status !== "running" || active.steps[index]?.status !== "running")
        throw new ScopedBuildError("Build was cancelled or replaced; model output discarded.");
      requireCurrent(project, active);
      const steps = active.steps.map((s, i) => i === index ? { ...s, status: "completed" as const } : s);
      if (creating && active.candidateFiles.some(f => f.path === parsed.data.path))
        throw new ScopedBuildError("File appeared during generation; output discarded");
      const candidateFiles = creating
        ? [...active.candidateFiles, { path: parsed.data.path, content }]
        : active.candidateFiles.map(f => f.path === parsed.data.path ? { ...f, content } : f);
      const changed: ScopedBuild = { ...active, candidateFiles, steps, status: steps.every(s => s.status === "completed") ? "awaiting_verification" : "paused" };
      await store.updateProject(projectId, { plan: { ...project.plan!, scopedBuild: changed } });
      return changed;
    });
  } catch (e) {
    await storage.withProjectTransaction(projectId, async store => {
      const project = await store.getProject(projectId);
      const run = project?.plan?.scopedBuild;
      if (run?.id === runId && run.status === "running") {
        const changed: ScopedBuild = { ...run, status: "failed", error: e instanceof Error ? e.message : "Build failed",
          steps: run.steps.map((s, i) => i === index ? { ...s, status: "failed", error: e instanceof Error ? e.message : "Build failed" } : s) };
        await store.updateProject(projectId, { plan: { ...project!.plan!, scopedBuild: changed } });
      }
    });
    throw e;
  } finally { locks.delete(runId); }
}

async function completeLocal(prompt: string, signal: AbortSignal, run: ScopedBuild): Promise<string> {
  const timeout = AbortSignal.timeout(45000);
  const combined = AbortSignal.any([signal, timeout]);
  const result = await fetch(`${run.endpoint}/chat/completions`, {
    method: "POST", redirect: "error", signal: combined,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: run.model, stream: false, temperature: 0.2,
      max_tokens: run.maxOutputTokens, messages: [{ role: "user", content: prompt }] }),
  });
  if (!result.ok) throw new ScopedBuildError(`Local model returned HTTP ${result.status}`, 502);
  const reader = result.body?.getReader();
  if (!reader) throw new ScopedBuildError("Local model returned no response", 502);
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > run.maxOutputTokens * 12) throw new ScopedBuildError("Local model response exceeded byte budget");
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const resultBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const content = resultBody?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new ScopedBuildError("Local model returned no text", 502);
  return content;
}