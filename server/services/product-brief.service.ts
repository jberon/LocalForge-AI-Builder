import { createHash } from "node:crypto";
import { z } from "zod";
import { productBriefSchema, type Plan, type ProductBrief } from "@shared/schema";

// Plan JSONB is the canonical store. Missing brief means a pre-existing legacy
// plan: it is never implicitly upgraded or blocked by the reliable-build contract.
const suggestedBriefSchema = z.object({
  targetUsers: productBriefSchema.shape.targetUsers.optional(),
  workflows: productBriefSchema.shape.workflows.optional(),
  screens: productBriefSchema.shape.screens.optional(),
  dataNeeds: productBriefSchema.shape.dataNeeds.optional(),
  nonGoals: productBriefSchema.shape.nonGoals.optional(),
  states: productBriefSchema.shape.states.optional(),
  acceptanceOutcomes: z.array(z.string().min(1).max(1000)).max(50).optional(),
}).strict();

function proposed(value: string): string {
  return `Proposed (confirm or edit): ${value.trim().slice(0, 950)}`;
}

export function initialProductBrief(
  plan: Pick<Plan, "summary" | "steps" | "assumptions"> & Partial<Pick<Plan, "filePlan" | "dataModel">>,
  originalRequest = "",
  suggestions?: unknown,
): ProductBrief {
  const goal = (originalRequest.trim() || plan.summary.trim()).slice(0, 4000);
  const request = originalRequest.toLowerCase();
  const candidate = suggestedBriefSchema.safeParse(suggestions);
  const suggested: z.infer<typeof suggestedBriefSchema> = candidate.success ? candidate.data : {};
  const fromPlan = (items: string[] | undefined, fallback: string) =>
    items?.length ? items.map(proposed) : [proposed(fallback)];
  const explicitUser = originalRequest.match(/\bfor (?:my|our|the|a|an) ([a-z][a-z -]{1,48}?)(?=,|\.| who | to | with |$)/i)?.[1]?.trim();
  const mentionsUser = /\b(customers?|clients?|staff|employees?|operators?|admins?|teams?|patients?|students?)\b/.test(request);
  const mentionsData = /\b(persist|save|storage|database|api|static|offline|mock|localstorage|no data)\b/.test(request);
  const title = plan.steps.find(step => step.type === "component")?.title || plan.summary;
  const planScreens = (Array.isArray(plan.filePlan) ? plan.filePlan : [])
    .filter(file => /\b(page|screen|view|dashboard)\b/i.test(`${file.path} ${file.purpose}`))
    .map(file => file.purpose);
  const planData = Array.isArray(plan.dataModel?.entities)
    ? plan.dataModel.entities.map(entity => `${entity.name} records`) : [];
  const questions: string[] = [];
  if (!mentionsUser && !explicitUser) {
    questions.push("Who will use this product, and what is their main task?");
  }
  if (!mentionsData) {
    questions.push("What information must be saved, and where should it live?");
  }
  const outcomes = suggested.acceptanceOutcomes?.length
    ? suggested.acceptanceOutcomes
    : plan.steps.map(step => `${step.title}: ${step.description}`.trim()).filter(Boolean);
  return {
    version: 1,
    goal,
    targetUsers: explicitUser
      ? [`From request: ${explicitUser}`]
      : fromPlan(suggested.targetUsers, mentionsUser ? "users named in the request" : "the product's primary operator"),
    workflows: fromPlan(suggested.workflows, `use ${title} to achieve the requested goal`),
    screens: fromPlan(suggested.screens || planScreens, `a main screen for ${title}`),
    dataNeeds: mentionsData
      ? [`From request: ${originalRequest.trim().slice(0, 300)}`]
      : fromPlan(suggested.dataNeeds || planData, "no persistence decision yet"),
    nonGoals: fromPlan(suggested.nonGoals, "features outside the approved primary workflows"),
    states: {
      empty: proposed(suggested.states?.empty || "explain the empty state and offer the first action"),
      loading: proposed(suggested.states?.loading || "show progress while the primary action is processing"),
      error: proposed(suggested.states?.error || "show the error and an appropriate retry action"),
      success: proposed(suggested.states?.success || "confirm completion and show the updated result"),
    },
    assumptions: [
      ...(Array.isArray(plan.assumptions) ? plan.assumptions : []).map(proposed),
      "Proposed defaults in this brief are not confirmed requirements; edit them before approval.",
    ],
    questions,
    criteria: outcomes.map((outcome, index) => ({
      id: `AC-${String(index + 1).padStart(3, "0")}`,
      outcome: proposed(outcome),
      verification: "manual" as const,
      progress: "pending" as const,
    })),
  };
}

export function briefDigest(brief: ProductBrief): string {
  // Progress is evidence, not scope. Normalize it away before hashing.
  const { version, ...scope } = brief;
  return createHash("sha256").update(JSON.stringify({
    ...scope,
    criteria: scope.criteria.map(({ progress, ...criterion }) => criterion),
  })).digest("hex");
}

export function validateBriefForApproval(brief: ProductBrief): string | null {
  const parsed = productBriefSchema.safeParse(brief);
  if (!parsed.success) return "Invalid product brief";
  if (!brief.goal.trim()) return "Add a product goal";
  if (!brief.targetUsers.some(s => s.trim())) return "Describe the target users";
  if (!brief.workflows.some(s => s.trim())) return "Describe a primary workflow";
  if (!brief.screens.some(s => s.trim())) return "List the product screens";
  if (!brief.dataNeeds.some(s => s.trim())) return "Describe data storage needs (or say none)";
  if (!brief.nonGoals.some(s => s.trim())) return "List non-goals (or say none)";
  if (Object.values(brief.states).some(value => !value.trim())) return "Describe empty, loading, error and success states";
  if (brief.questions.some(q => q.trim())) return "Resolve consequential open questions before approval";
  if (!brief.criteria.length) return "Add at least one observable acceptance criterion";
  if (brief.criteria.some(c => !c.outcome.trim())) return "Every acceptance criterion needs an outcome";
  if (new Set(brief.criteria.map(c => c.id)).size !== brief.criteria.length) return "Acceptance IDs must be unique";
  return null;
}

export function hasCurrentBriefApproval(plan: Plan): boolean {
  return !!plan.brief && plan.approvedBriefVersion === plan.brief.version
    && plan.approvedBriefDigest === briefDigest(plan.brief);
}