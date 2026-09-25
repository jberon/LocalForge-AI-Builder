import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Project } from "@shared/schema";
import { briefDigest, initialProductBrief } from "./product-brief.service";

const state = vi.hoisted(() => ({ project: null as Project | null }));
vi.mock("../storage", () => ({
  storage: {
    getProject: async () => state.project ? structuredClone(state.project) : undefined,
    updateProject: async (_: string, update: Partial<Project>) => {
      state.project = { ...state.project!, ...structuredClone(update) };
      return structuredClone(state.project);
    },
    withProjectTransaction: async (_: string, work: (store: unknown) => Promise<unknown>) => {
      const { storage } = await import("../storage");
      return work(storage);
    },
  },
}));
import { beginScopedBuild, cancelScopedBuild, executeScopedStep, getScopedBuild, retryScopedBuild } from "./scoped-build.service";

beforeEach(() => {
  const brief = initialProductBrief({
    summary: "Records search", assumptions: [],
    steps: [
      { id: "1", title: "Search records", description: "Add search", type: "component", status: "pending" },
      { id: "2", title: "Filter records", description: "Add filter", type: "component", status: "pending" },
    ],
  }, "For my staff, save records locally");
  brief.questions = [];
  state.project = {
    id: "one", name: "One", messages: [], createdAt: 1, updatedAt: 1,
    generatedFiles: [{ path: "src/App.jsx", content: "import React from 'react';\nconst App = () => <p>Old</p>;" },
      { path: "package.json", content: '{"dependencies":{"react":"18.3.1"}}' }],
    plan: { id: "plan", summary: "Records search", status: "approved", createdAt: 1,
      steps: [{ id: "1", title: "Search records", description: "Add search", type: "component", status: "pending" },
        { id: "2", title: "Filter records", description: "Add filter", type: "component", status: "pending" }],
      brief, approvedBriefVersion: 1, approvedBriefDigest: briefDigest(brief) },
  };
});
const start = () => beginScopedBuild("one", { endpoint: "http://127.0.0.1:1234/v1", model: "local", maxContextTokens: 8192,
  mappings: [
    { stepId: "1", file: "src/App.jsx", criteria: ["AC-001"] },
    { stepId: "2", file: "src/App.jsx", criteria: ["AC-002"] },
  ] });

describe("staged scoped-build lifecycle", () => {
  it("assembles an empty greenfield project at its explicitly approved app entry, creates a dependent source, then patches the entry without touching working files", async () => {
    state.project!.generatedFiles = undefined;
    state.project!.plan!.filePlan = [
      { path: "App.jsx", purpose: "App entry", dependencies: ["components/Header.jsx"] },
      { path: "components/Header.jsx", purpose: "Header" },
    ];
    state.project!.plan!.steps[0].title = "App";
    state.project!.plan!.steps[0].description = "App";
    const started = await beginScopedBuild("one", {
      starterId: "internal-records", starterEntryPath: "App.jsx",
      endpoint: "http://localhost:1234", model: "local", maxContextTokens: 32768,
      mappings: [
        { stepId: "1", file: "App.jsx", criteria: ["AC-001"] },
        { stepId: "2", file: "components/Header.jsx", criteria: ["AC-002"] },
      ],
    });
    expect(started.starter?.entryPath).toBe("App.jsx");
    expect(started.steps.map(s => s.allowedFiles[0])).toEqual(["components/Header.jsx", "App.jsx"]);
    expect(started.candidateFiles.find(f => f.path === "src/main.jsx")?.content).toContain('import("../App.jsx")');
    expect(started.candidateFiles.some(f => f.path === "src/App.jsx")).toBe(false);
    expect(state.project!.generatedFiles).toBeUndefined();
    await expect(executeScopedStep("one", started.id, async () =>
      JSON.stringify({ path: "components/Other.jsx", content: "export default () => null" }))).rejects.toThrow("out-of-scope");
    await retryScopedBuild("one", started.id);
    await expect(executeScopedStep("one", started.id, async () =>
      JSON.stringify({ path: "components/Header.jsx", find: "X", replace: "Y" }))).rejects.toThrow("single-file");
    await retryScopedBuild("one", started.id);
    await expect(executeScopedStep("one", started.id, async () =>
      JSON.stringify({ path: "components/Header.jsx", content: 'import Future from "./Future.jsx";\nexport default Future;' }))).rejects.toThrow("Missing or unsafe local dependency");
    await retryScopedBuild("one", started.id);
    await expect(executeScopedStep("one", started.id, async () =>
      JSON.stringify({ path: "components/Header.jsx", content: "x".repeat(3000) }))).rejects.toThrow("output budget");
    expect(state.project!.plan!.scopedBuild!.candidateFiles.some(f => f.path === "components/Header.jsx")).toBe(false);
    await retryScopedBuild("one", started.id);
    const staged = await executeScopedStep("one", started.id, async prompt => {
      expect(JSON.parse(prompt).operation).toBe("create_approved");
      return JSON.stringify({ path: "components/Header.jsx", content: "export default function Header() { return <h1>Records</h1>; }" });
    });
    expect(staged.candidateFiles.some(f => f.path === "components/Header.jsx")).toBe(true);
    const done = await executeScopedStep("one", started.id, async prompt => {
      const selected = JSON.parse(prompt);
      expect(selected.operation).toBe("patch_existing");
      expect(selected.visibleExcerpt).toContain("function App()");
      return JSON.stringify({ path: "App.jsx", find: "function App()", replace: "function App() /* scoped */" });
    });
    expect(done.status).toBe("awaiting_verification");
    expect(done.candidateFiles.find(f => f.path === "App.jsx")?.content).toContain("function App() /* scoped */");
    expect(state.project!.generatedFiles).toBeUndefined();
  });

  it("stages dependency-ordered changes without promoting working code and resumes on reload", async () => {
    const run = await start();
    const first = await executeScopedStep("one", run.id, async prompt => {
      expect(prompt).toContain("AC-001");
      expect(prompt).toContain("approvedBrief");
      expect(prompt).toContain("nonGoals");
      expect(prompt).toContain("Search records");
      expect(prompt).toContain("Add search");
      return JSON.stringify({ path: "src/App.jsx", find: "Old", replace: "Search" });
    });
    expect(first.status).toBe("paused");
    expect(first.steps[1].dependencies).toEqual(["1"]);
    expect((await getScopedBuild("one"))?.steps[0].status).toBe("completed");
    const last = await executeScopedStep("one", run.id, async () => JSON.stringify({ path: "src/App.jsx", find: "Search", replace: "Filter" }));
    expect(last.status).toBe("awaiting_verification");
    expect(last.candidateFiles[0].content).toContain("Filter");
    expect(state.project!.generatedFiles![0].content).toContain("Old");
    expect(state.project!.generatedCode).toBeUndefined();
  });

  it("rejects out-of-scope output, preserves working files and allows retry", async () => {
    const run = await start();
    await expect(executeScopedStep("one", run.id, async () => JSON.stringify({ path: "../other", find: "Old", replace: "stolen" }))).rejects.toThrow("out-of-scope");
    expect(state.project!.plan!.scopedBuild!.status).toBe("failed");
    expect(state.project!.generatedFiles![0].content).toContain("Old");
    expect((await retryScopedBuild("one", run.id)).steps[0].status).toBe("pending");
  });

  it("discards in-flight result after cancellation or working revision change", async () => {
    const run = await start();
    let release!: (value: string) => void;
    const pending = executeScopedStep("one", run.id, async () => new Promise(resolve => { release = resolve; }));
    await vi.waitFor(() => expect(state.project!.plan!.scopedBuild!.status).toBe("running"));
    await cancelScopedBuild("one", run.id);
    release(JSON.stringify({ path: "src/App.jsx", find: "Old", replace: "Changed" }));
    await expect(pending).rejects.toThrow("cancelled");
    expect(state.project!.plan!.scopedBuild!.status).toBe("cancelled");
    const again = await start();
    const pending2 = executeScopedStep("one", again.id, async () => new Promise(resolve => { release = resolve; }));
    await vi.waitFor(() => expect(state.project!.plan!.scopedBuild!.status).toBe("running"));
    state.project!.generatedFiles![0].content = "User edited concurrently";
    release(JSON.stringify({ path: "src/App.jsx", find: "Old", replace: "Changed" }));
    await expect(pending2).rejects.toThrow("working project changed");
    expect(state.project!.generatedFiles![0].content).toBe("User edited concurrently");
  });
});