import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Plan } from "@shared/schema";
import { ScopedBuildPanel } from "./scoped-build-panel";

const apiRequest = vi.fn();
vi.mock("@/lib/queryClient", () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); apiRequest.mockReset(); });

const plan: Plan = {
  id: "p1", summary: "Records", status: "approved", createdAt: 1,
  brief: { version: 1, goal: "Search records", targetUsers: [], workflows: [], screens: [],
    dataNeeds: [], nonGoals: [], assumptions: [], questions: [],
    states: { empty: "", loading: "", error: "", success: "" },
    criteria: [{ id: "AC-001", outcome: "Search works", verification: "manual", progress: "pending" }] },
  filePlan: [{ path: "src/App.jsx", purpose: "Search interface" }],
  steps: [{ id: "s1", title: "Search", description: "Search records", type: "component", status: "pending" }],
};
const run = {
  schemaVersion: 1 as const, id: "a0000000-0000-4000-8000-000000000001", planId: "p1",
  briefVersion: 1, briefDigest: "digest", baseDigest: "base", scopeDigest: "scope",
  model: "local", endpoint: "http://127.0.0.1:1234/v1", maxContextTokens: 8192, maxOutputTokens: 2048,
  createdAt: 1, status: "ready" as const, candidateFiles: [],
  steps: [{ id: "s1", title: "Search", description: "Search records", status: "pending" as const,
    requirementIds: ["AC-001"], allowedFiles: ["src/App.jsx"], dependencies: [], contextTokens: 0 }],
};

describe("scoped-build controls", () => {
  it("offers approved new paths and explicitly maps the starter app entry to the approved root file", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ run: null }) })));
    apiRequest.mockResolvedValue({ json: async () => run });
    const greenfield: Plan = {
      ...plan,
      steps: [...plan.steps, { id: "s2", title: "Header", description: "Header component", type: "component", status: "pending" }],
      filePlan: [{ path: "App.jsx", purpose: "Entry" }, { path: "components/Header.jsx", purpose: "New header" }],
    };
    render(<ScopedBuildPanel projectId="one" plan={greenfield} />);
    fireEvent.change(screen.getByLabelText("Foundation"), { target: { value: "internal-records" } });
    fireEvent.change(screen.getByLabelText(/Approved path for starter app entry/), { target: { value: "App.jsx" } });
    const paths = screen.getAllByLabelText("File");
    fireEvent.change(paths[0], { target: { value: "App.jsx" } });
    fireEvent.change(paths[1], { target: { value: "components/Header.jsx" } });
    fireEvent.change(screen.getByLabelText("Loaded builder model"), { target: { value: "local" } });
    fireEvent.click(screen.getByRole("button", { name: "Begin scoped build" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("POST", "/api/projects/one/scoped-build",
      expect.objectContaining({
        starterId: "internal-records", starterEntryPath: "App.jsx",
        mappings: [
          { stepId: "s1", file: "App.jsx", criteria: ["AC-001"] },
          { stepId: "s2", file: "components/Header.jsx", criteria: ["AC-001"] },
        ],
      })));
  });

  it("submits explicit mapping, displays failure and retries then resumes a step", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ run: null }) })));
    apiRequest.mockResolvedValueOnce({ json: async () => run })
      .mockResolvedValueOnce({ json: async () => ({ ...run, status: "failed", error: "Model response invalid" }) })
      .mockResolvedValueOnce({ json: async () => ({ ...run, status: "paused" }) })
      .mockResolvedValueOnce({ json: async () => ({ ...run, status: "awaiting_verification" }) });
    render(<ScopedBuildPanel projectId="one" plan={plan} />);
    fireEvent.change(screen.getByLabelText("Loaded builder model"), { target: { value: "local" } });
    fireEvent.click(screen.getByRole("button", { name: "Begin scoped build" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("POST", "/api/projects/one/scoped-build",
      expect.objectContaining({ mappings: [{ stepId: "s1", file: "src/App.jsx", criteria: ["AC-001"] }] })));
    fireEvent.click(await screen.findByRole("button", { name: "Run first step" }));
    expect(await screen.findByText("Model response invalid")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry failed step" }));
    fireEvent.click(await screen.findByRole("button", { name: "Run first step" }));
    expect(await screen.findByText(/Candidate staged/)).toBeInTheDocument();
  });

  it("cancels a resumable persisted run without touching files", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ run: { ...run, status: "paused" } }) })));
    apiRequest.mockResolvedValue({ json: async () => ({ ...run, status: "cancelled" }) });
    render(<ScopedBuildPanel projectId="one" plan={{ ...plan, scopedBuild: { ...run, status: "paused" } }} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel staged build" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("POST", `/api/projects/one/scoped-build/${run.id}/cancel`, {}));
    expect(await screen.findByText(/cancelled/)).toBeInTheDocument();
  });
});