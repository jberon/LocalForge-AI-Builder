import { detectModelRole } from "@shared/schema";
import type { PlannerMode } from "./types";
import {
  PLANNER_DESIGN_MODE_INSTRUCTIONS,
  PLANNER_REVIEW_MODE_INSTRUCTIONS,
  PLANNER_REASONING_INSTRUCTIONS,
  PLANNER_DEFAULT_INSTRUCTIONS,
  BUILDER_CODING_INSTRUCTIONS,
  BUILDER_DEFAULT_INSTRUCTIONS,
} from "../../prompts/model-instructions";

export function getModelInstructions(
  modelName: string,
  role: "planner" | "builder",
  mode?: PlannerMode
): string {
  const modelRole = detectModelRole(modelName);

  if (role === "planner") {
    if (mode === "design") return PLANNER_DESIGN_MODE_INSTRUCTIONS;
    if (mode === "review") return PLANNER_REVIEW_MODE_INSTRUCTIONS;
    if (modelRole === "reasoning") return PLANNER_REASONING_INSTRUCTIONS;
    return PLANNER_DEFAULT_INSTRUCTIONS;
  }

  if (modelRole === "coding") return BUILDER_CODING_INSTRUCTIONS;
  return BUILDER_DEFAULT_INSTRUCTIONS;
}
