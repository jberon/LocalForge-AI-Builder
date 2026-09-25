import { describe, expect, it } from "vitest";
import { briefDigest, hasCurrentBriefApproval, initialProductBrief, validateBriefForApproval } from "./product-brief.service";

describe("product brief contract", () => {
  const draft = () => initialProductBrief({
    summary: "Track incoming invoices",
    assumptions: ["Private use"],
    steps: [{ id: "1", title: "Invoice list", description: "Show saved invoices", type: "component", status: "pending" }],
  });

  it("starts with explicit questions and stable observable criterion IDs", () => {
    const brief = draft();
    expect(brief.criteria[0]).toMatchObject({
      id: "AC-001", verification: "manual", progress: "pending",
    });
    expect(brief.questions).toHaveLength(2);
    expect(brief.workflows[0]).toContain("Invoice list");
    expect(brief.screens[0]).toContain("Invoice list");
    expect(brief.dataNeeds[0]).toContain("Proposed");
    expect(brief.nonGoals[0]).toContain("approved primary workflows");
    expect(Object.values(brief.states).every(Boolean)).toBe(true);
    expect(brief.assumptions).toContain("Proposed defaults in this brief are not confirmed requirements; edit them before approval.");
    expect(validateBriefForApproval(brief)).toBeTruthy();
    expect(initialProductBrief({
      summary: "Records", steps: [], assumptions: [],
    }, "For my staff, save records in a database").questions).toEqual([]);
  });

  it("uses validated planner detail as labeled proposals and never promotes guesses to known facts", () => {
    const brief = initialProductBrief({
      summary: "Invoice tool", assumptions: [],
      steps: [{ id: "1", title: "Build invoice list", description: "Show invoices", type: "component", status: "pending" }],
      filePlan: [{ path: "pages/Invoices.tsx", purpose: "Invoice page" }],
    }, "For my staff, save invoices in a database", {
      workflows: ["Create and review invoices"], screens: ["Invoice list"],
      dataNeeds: ["Invoice records"], targetUsers: ["Customers"],
      acceptanceOutcomes: ["A saved invoice appears in the list"],
    });
    expect(brief.goal).toBe("For my staff, save invoices in a database");
    expect(brief.targetUsers).toEqual(["From request: staff"]);
    expect(brief.workflows[0]).toContain("Proposed (confirm or edit): Create and review invoices");
    expect(brief.screens[0]).toContain("Proposed");
    expect(brief.criteria[0].outcome).toContain("A saved invoice appears");
    expect(brief.questions).toEqual([]);
    const malformed = initialProductBrief({
      summary: "Invoice tool", assumptions: [], steps: [],
    }, "", { workflows: [42] });
    expect(malformed.workflows[0]).toContain("Invoice tool");
  });

  it("requires complete reviewed scope, then binds approval to its revision and digest", () => {
    const brief = draft();
    brief.targetUsers = ["Bookkeeper"];
    brief.workflows = ["Save an invoice"];
    brief.screens = ["Invoices"];
    brief.dataNeeds = ["Persist invoices"];
    brief.nonGoals = ["Payments"];
    brief.states = {
      empty: "Invite first invoice", loading: "Show progress",
      error: "Show retry", success: "Show saved row",
    };
    brief.questions = [];
    expect(validateBriefForApproval(brief)).toBeNull();
    const digest = briefDigest(brief);
    const plan = {
      id: "plan1", summary: brief.goal, steps: [], status: "approved" as const,
      createdAt: 1, brief, approvedBriefVersion: 1, approvedBriefDigest: digest,
    };
    expect(hasCurrentBriefApproval(plan)).toBe(true);
    brief.criteria[0].progress = "blocked";
    expect(hasCurrentBriefApproval(plan)).toBe(true);
    brief.workflows = ["Delete an invoice"];
    expect(hasCurrentBriefApproval(plan)).toBe(false);
    brief.version = 2;
    expect(hasCurrentBriefApproval(plan)).toBe(false);
  });
});