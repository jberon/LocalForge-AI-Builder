import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@shared/schema";
import { briefDigest, initialProductBrief } from "./product-brief.service";

const state = vi.hoisted(() => ({
  project: null as Project | null,
  versions: [] as Array<{ id: string; project: Project }>,
  failSecondVersion: false,
}));
vi.mock("../storage", () => {
  const store = {
    async getProject() { return state.project ? structuredClone(state.project) : undefined; },
    async updateProject(_: string, update: Partial<Project>) {
      state.project = { ...state.project!, ...structuredClone(update) };
      return structuredClone(state.project);
    },
    async createVersion() {
      if (state.failSecondVersion && state.versions.length === 1) throw new Error("Synthetic post-version write failed");
      const item = { id: `version-${state.versions.length + 1}`, project: structuredClone(state.project!) };
      state.versions.push(item);
      return { id: item.id };
    },
    async restoreVersion(_: string, id: string) {
      const snapshot = state.versions.find(v => v.id === id);
      if (!snapshot) return undefined;
      state.project = structuredClone(snapshot.project);
      return structuredClone(state.project);
    },
    async withProjectTransaction(_: string, action: (store: unknown) => Promise<unknown>) {
      const before = structuredClone(state.project);
      const versions = structuredClone(state.versions);
      try { return await action(store); }
      catch (error) { state.project = before; state.versions = versions; throw error; }
    },
  };
  return { storage: store };
});
import { executeScopedStep, makeManifest, workingDigest } from "./scoped-build.service";
import { BOUNDARY_IDS } from "./scoped-native-adapter.service";
import { blockedRuntimeAdapter, cancelScopedVerification, interruptStaleVerification, promoteScopedCandidate, recoverScopedBuild, verifyScopedCandidate, type VerificationAdapter } from "./scoped-verification.service";

beforeEach(() => {
  state.versions = [];
  state.failSecondVersion = false;
  const brief = initialProductBrief({
    summary: "Synthetic counter", steps: [{ id: "one", title: "Counter", description: "Count records",
      type: "component", status: "pending" }],
  }, "For my staff, save records locally");
  brief.questions = [];
  brief.criteria[0].verification = "machine";
  state.project = { id: "synthetic", name: "Synthetic", messages: [], createdAt: 1, updatedAt: 1,
    generatedFiles: [{ path: "src/App.ts", content: "export const value: number = 1;" }],
    plan: { id: "plan", summary: "Synthetic counter", status: "approved", createdAt: 1, brief,
      approvedBriefVersion: brief.version, approvedBriefDigest: briefDigest(brief),
      steps: [{ id: "one", title: "Counter", description: "Count records", type: "component", status: "pending" }],
      filePlan: [{ path: "src/App.ts", purpose: "Counter" }] },
  };
  const run = makeManifest(state.project, { endpoint: "http://127.0.0.1:1234/v1", model: "local", maxContextTokens: 8192 });
  run.status = "awaiting_verification";
  run.steps[0].status = "completed";
  run.candidateFiles[0].content = "export const value: number = 2;";
  state.project.plan!.scopedBuild = run;
});

const simulatedIsolatedEvidence: VerificationAdapter = {
  // Test double verifies lifecycle only. It is never registered on the server.
  async verify() { return { checks: [
    ...BOUNDARY_IDS.map(kind =>
      ({ id: `boundary:${kind}`, kind: "isolation", status: "passed" as const, message: "Synthetic test double only" })),
    ...["starter-contract", "persistence", "interaction", "responsive"].map(kind =>
      ({ id: `runtime:${kind}`, kind, status: "passed" as const, message: "Synthetic test double only" })),
    { id: "criterion:AC-001", kind: "machine", status: "passed" as const, message: "Synthetic test double only" },
  ] }; },
};
const runId = () => state.project!.plan!.scopedBuild!.id;

describe("synthetic scoped promotion transaction (not runtime qualification)", () => {
  it("threads an approved brief through starter staging, one scoped model patch, static checks, blocked native runtime and synthetic recovery", async () => {
    const project = state.project!;
    project.generatedFiles = [];
    project.plan!.filePlan = [{ path: "src/App.jsx", purpose: "Private records interface" }];
    project.plan!.brief!.criteria[0].outcome = "Starter CRUD persists after reload";
    project.plan!.approvedBriefDigest = briefDigest(project.plan!.brief!);
    const run = makeManifest(project, { starterId: "internal-records", starterEntryPath: "src/App.jsx",
      endpoint: "http://127.0.0.1:1234/v1", model: "qwen-32k-local", maxContextTokens: 32768,
      mappings: [{ stepId: "one", file: "src/App.jsx", criteria: ["AC-001"] }] });
    project.plan!.scopedBuild = run;
    const staged = await executeScopedStep("synthetic", run.id, async prompt => {
      expect(JSON.parse(prompt).visibleExcerpt).toContain("const CONFIG =");
      return JSON.stringify({ path: "src/App.jsx", find: "const CONFIG =",
        replace: "const CONFIG = /* scoped fixture */" });
    });
    expect(staged.status).toBe("awaiting_verification");
    expect(state.project!.generatedFiles).toEqual([]);
    const blocked = await verifyScopedCandidate("synthetic", run.id, blockedRuntimeAdapter);
    expect(blocked.status).toBe("blocked");
    await expect(promoteScopedCandidate("synthetic", run.id, blocked.candidateDigest)).rejects.toThrow("not passed");
    // Simulated runtime results validate the promotion contract, NOT Chromium.
    const evidence = await verifyScopedCandidate("synthetic", run.id, simulatedIsolatedEvidence);
    expect(evidence.status).toBe("passed");
    const promoted = await promoteScopedCandidate("synthetic", run.id, evidence.candidateDigest);
    expect(state.project!.generatedFiles?.some(f => f.path === "src/App.jsx")).toBe(true);
    expect(state.versions).toHaveLength(2);
    await recoverScopedBuild("synthetic", run.id, promoted.workingDigest);
    expect(state.project!.generatedFiles).toEqual([]);
  });
  it("blocks the explicitly unavailable adapter and leaves working code and versions untouched", async () => {
    const evidence = await verifyScopedCandidate("synthetic", runId(), blockedRuntimeAdapter);
    expect(evidence.status).toBe("blocked");
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow("not passed");
    expect(state.project!.generatedFiles![0].content).toContain("= 1");
    expect(state.versions).toHaveLength(0);
  });
  it("cannot promote otherwise passing synthetic checks if even one isolation boundary is omitted", async () => {
    const incomplete: VerificationAdapter = { verify: async () => ({
      checks: (await simulatedIsolatedEvidence.verify([], new AbortController().signal)).checks
        .filter(check => check.id !== `boundary:${BOUNDARY_IDS[0]}`),
    }) };
    const evidence = await verifyScopedCandidate("synthetic", runId(), incomplete);
    expect(evidence.status).toBe("blocked");
    expect(evidence.checks.find(c => c.id === `boundary:${BOUNDARY_IDS[0]}`)?.status).toBe("blocked");
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow("not passed");
    expect(state.versions).toHaveLength(0);
  });
  it("promotes only checked revision, saves both versions atomically and guards recovery", async () => {
    const evidence = await verifyScopedCandidate("synthetic", runId(), simulatedIsolatedEvidence);
    expect(evidence.status).toBe("passed");
    state.project!.generatedFiles![0].content = "export const value: number = 3;";
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow("changed");
    state.project!.generatedFiles![0].content = "export const value: number = 1;";
    const result = await promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest);
    expect(state.versions.map(v => v.project.generatedFiles![0].content)).toEqual([
      "export const value: number = 1;", "export const value: number = 2;",
    ]);
    expect(state.project!.generatedFiles![0].content).toContain("= 2");
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow();
    state.project!.generatedFiles![0].content = "User edit";
    await expect(recoverScopedBuild("synthetic", runId(), result.workingDigest)).rejects.toThrow("changed");
    state.project!.generatedFiles![0].content = "export const value: number = 2;";
    expect(workingDigest(state.project!)).toBe(result.workingDigest);
    await recoverScopedBuild("synthetic", runId(), result.workingDigest);
    expect(state.project!.generatedFiles![0].content).toContain("= 1");
  });
  it("rolls back preimage and file mutation if post-version persistence fails", async () => {
    const evidence = await verifyScopedCandidate("synthetic", runId(), simulatedIsolatedEvidence);
    state.failSecondVersion = true;
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow("Synthetic");
    expect(state.project!.generatedFiles![0].content).toContain("= 1");
    expect(state.versions).toHaveLength(0);
  });
  it("invalidates previous passing evidence before a retry, then persists cancellation and restart interruption", async () => {
    await verifyScopedCandidate("synthetic", runId(), simulatedIsolatedEvidence);
    let release!: (value: Awaited<ReturnType<VerificationAdapter["verify"]>>) => void;
    const waiting = verifyScopedCandidate("synthetic", runId(), {
      verify: async () => new Promise(resolve => { release = resolve; }),
    });
    const rejected = expect(waiting).rejects.toThrow("cancelled");
    await vi.waitFor(() => expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("running"));
    await vi.waitFor(() => expect(release).toBeTypeOf("function"), { timeout: 10_000 });
    expect(state.project!.plan!.scopedBuild!.verification?.checks.some(c => c.status === "passed")).toBe(false);
    expect(cancelScopedVerification(runId())).toBe(true);
    release(await simulatedIsolatedEvidence.verify([], new AbortController().signal));
    await rejected;
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("blocked");
    state.project!.plan!.scopedBuild!.verification!.status = "running";
    state.project!.plan!.scopedBuild!.verification!.leaseExpiresAt = Date.now() + 120_000;
    await interruptStaleVerification("synthetic");
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("running");
    state.project!.plan!.scopedBuild!.verification!.leaseExpiresAt = Date.now() - 1;
    await interruptStaleVerification("synthetic");
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("blocked");
  });
  it("refuses to commit evidence after another server takes the persisted owner lease", async () => {
    let release!: (value: Awaited<ReturnType<VerificationAdapter["verify"]>>) => void;
    const waiting = verifyScopedCandidate("synthetic", runId(), {
      verify: async () => new Promise(resolve => { release = resolve; }),
    });
    const rejected = expect(waiting).rejects.toThrow("Candidate changed");
    await vi.waitFor(() => expect(release).toBeTypeOf("function"), { timeout: 10_000 });
    state.project!.plan!.scopedBuild!.verification!.ownerId = "99999999-9999-4999-9999-999999999999";
    release(await simulatedIsolatedEvidence.verify([], new AbortController().signal));
    await rejected;
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("running");
    expect(state.project!.plan!.scopedBuild!.verification?.checks.some(c => c.status === "passed")).toBe(false);
    state.project!.plan!.scopedBuild!.verification!.leaseExpiresAt = Date.now() - 1;
    await interruptStaleVerification("synthetic");
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("blocked");
  });
});