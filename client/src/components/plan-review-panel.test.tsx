import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlanReviewPanel } from "./plan-review-panel";
import type { Plan } from "@shared/schema";

const apiRequest = vi.fn(async (_method: string, _url: string, _body?: unknown) => ({ json: async () => ({}) }));
const invalidateQueries = vi.fn(async (_options: unknown) => undefined);
vi.mock("@/lib/queryClient", () => ({
  apiRequest: (method: string, url: string, body?: unknown) => apiRequest(method, url, body),
  queryClient: { invalidateQueries: (options: unknown) => invalidateQueries(options) },
}));

describe("product brief review", () => {
  const plan: Plan = {
    id: "plan-1", summary: "Track invoices", steps: [], status: "draft", createdAt: 1,
    brief: {
      version: 1, goal: "Track invoices", targetUsers: [], workflows: [],
      screens: [], dataNeeds: [], nonGoals: [],
      states: { empty: "", loading: "", error: "", success: "" },
      assumptions: ["Invoices are private"], questions: ["Who uses it?"],
      criteria: [{ id: "AC-001", outcome: "Invoice appears in list", verification: "manual", progress: "pending" }],
    },
  };

  it("edits and saves an expected revision, then passes that revision to approval", async () => {
    const onApprove = vi.fn();
    render(<PlanReviewPanel plan={plan} projectId="project-1" onApprove={onApprove}
      onReject={vi.fn()} onBuild={vi.fn()} />);
    expect(screen.getByText(/Product brief · revision 1/)).toBeInTheDocument();
    expect(screen.getByText(/AC-001 · pending/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revise brief" }));
    fireEvent.change(screen.getByLabelText("Target users"), { target: { value: "Bookkeeper" } });
    fireEvent.click(screen.getByRole("button", { name: "Save revision" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith(
      "PUT", "/api/projects/project-1/plan/brief", expect.objectContaining({
        planId: "plan-1", expectedVersion: 1,
        brief: expect.objectContaining({ targetUsers: ["Bookkeeper"] }),
      }),
    ));
    fireEvent.click(screen.getByRole("button", { name: "Approve Plan" }));
    expect(onApprove).toHaveBeenCalledWith(plan);
  });

  it("revises a completed brief into a new draft rather than treating it as locked", async () => {
    apiRequest.mockClear();
    render(<PlanReviewPanel plan={{ ...plan, status: "completed", buildRun: {
      id: "run-1", briefVersion: 1, briefDigest: "digest", startedAt: 10,
    } }} projectId="project-1" onApprove={vi.fn()} onReject={vi.fn()} onBuild={vi.fn()} />);
    expect(screen.getByText(/Last build: run-1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revise brief" }));
    fireEvent.change(screen.getByLabelText("Primary workflows"), { target: { value: "Review invoices" } });
    fireEvent.click(screen.getByRole("button", { name: "Save revision" }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith(
      "PUT", "/api/projects/project-1/plan/brief", expect.objectContaining({
        expectedVersion: 1, brief: expect.objectContaining({ workflows: ["Review invoices"] }),
      }),
    ));
  });
});