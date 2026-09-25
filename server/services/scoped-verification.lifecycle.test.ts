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
import { makeManifest, workingDigest } from "./scoped-build.service";
import { cancelScopedVerification, interruptStaleVerification, promoteScopedCandidate, recoverScopedBuild, verifyScopedCandidate, type VerificationAdapter } from "./scoped-verification.service";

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
    ...["starter-contract", "persistence", "interaction", "responsive"].map(kind =>
      ({ id: `runtime:${kind}`, kind, status: "passed" as const, message: "Synthetic test double only" })),
    { id: "criterion:AC-001", kind: "machine", status: "passed" as const, message: "Synthetic test double only" },
  ] }; },
};
const runId = () => state.project!.plan!.scopedBuild!.id;

describe("synthetic scoped promotion transaction (not runtime qualification)", () => {
  it("blocks the real adapter and leaves working code and versions untouched", async () => {
    const evidence = await verifyScopedCandidate("synthetic", runId());
    expect(evidence.status).toBe("blocked");
    await expect(promoteScopedCandidate("synthetic", runId(), evidence.candidateDigest)).rejects.toThrow("not passed");
    expect(state.project!.generatedFiles![0].content).toContain("= 1");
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
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    expect(state.project!.plan!.scopedBuild!.verification?.checks.some(c => c.status === "passed")).toBe(false);
    expect(cancelScopedVerification(runId())).toBe(true);
    release(await simulatedIsolatedEvidence.verify([], new AbortController().signal));
    await rejected;
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("blocked");
    state.project!.plan!.scopedBuild!.verification!.status = "running";
    await interruptStaleVerification("synthetic");
    expect(state.project!.plan!.scopedBuild!.verification?.status).toBe("blocked");
  });
});