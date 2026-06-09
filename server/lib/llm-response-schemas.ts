import { z } from "zod";
import { getErrorMessage } from "./errors";

export const llmTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  type: z.enum(["plan", "build", "refine", "test", "review", "design"]).default("build"),
  status: z.enum(["pending", "in_progress", "completed", "failed"]).default("pending"),
  fileTarget: z.string().optional(),
  dependencies: z.array(z.string()).optional(),
});

export const llmPlanResponseSchema = z.object({
  summary: z.string(),
  architecture: z.string().optional(),
  qualityProfile: z.enum(["prototype", "demo", "production"]).default("demo"),
  designNotes: z.string().optional(),
  stackProfile: z.string().optional(),
  searchNeeded: z.boolean().default(false),
  searchQueries: z.array(z.string()).optional(),
  tasks: z.array(llmTaskSchema),
});

export const llmCodeBlockSchema = z.object({
  path: z.string(),
  content: z.string(),
  type: z.enum(["component", "hook", "service", "test", "config", "readme", "style"]).optional(),
});

export const llmBuildResponseSchema = z.object({
  files: z.array(llmCodeBlockSchema).optional(),
  explanation: z.string().optional(),
});

export const llmReviewResponseSchema = z.object({
  summary: z.string(),
  strengths: z.array(z.string()).default([]),
  issues: z.array(z.object({
    severity: z.enum(["high", "medium", "low"]).default("low"),
    file: z.string().optional(),
    description: z.string(),
  })).default([]),
  recommendations: z.array(z.string()).default([]),
});

export const llmRefineResponseSchema = z.object({
  changes: z.array(z.object({
    file: z.string(),
    action: z.enum(["modify", "add", "delete"]),
    content: z.string().optional(),
    reason: z.string().optional(),
  })),
  summary: z.string().optional(),
});

export const llmQuestionResponseSchema = z.object({
  answer: z.string(),
  followUp: z.array(z.string()).optional(),
  codeExample: z.string().optional(),
});

export type LLMPlanResponse = z.infer<typeof llmPlanResponseSchema>;
export type LLMBuildResponse = z.infer<typeof llmBuildResponseSchema>;
export type LLMReviewResponse = z.infer<typeof llmReviewResponseSchema>;
export type LLMRefineResponse = z.infer<typeof llmRefineResponseSchema>;
export type LLMQuestionResponse = z.infer<typeof llmQuestionResponseSchema>;
export type LLMTask = z.infer<typeof llmTaskSchema>;

export interface SafeParseResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  raw?: unknown;
}

export function extractJSON(text: string): string | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  return jsonMatch ? jsonMatch[0] : null;
}

export function safeParseJSON<T>(
  text: string,
  schema: z.ZodSchema<T>,
  options: { extractFromText?: boolean } = { extractFromText: true }
): SafeParseResult<T> {
  try {
    let jsonStr = text;
    
    if (options.extractFromText) {
      const extracted = extractJSON(text);
      if (!extracted) {
        return {
          success: false,
          error: "No JSON object found in response",
          raw: text,
        };
      }
      jsonStr = extracted;
    }

    const parsed = JSON.parse(jsonStr);
    const result = schema.safeParse(parsed);

    if (result.success) {
      return {
        success: true,
        data: result.data,
      };
    }

    return {
      success: false,
      error: result.error.errors.map(e => `${e.path.join(".")}: ${e.message}`).join("; "),
      raw: parsed,
    };
  } catch (e: unknown) {
    return {
      success: false,
      error: getErrorMessage(e),
      raw: text,
    };
  }
}

export function parsePlanResponse(text: string): SafeParseResult<LLMPlanResponse> {
  const result = safeParseJSON(text, llmPlanResponseSchema);
  if (result.success && result.data) {
    const data = result.data;
    const normalizedData: LLMPlanResponse = {
      summary: data.summary,
      qualityProfile: data.qualityProfile ?? "demo",
      searchNeeded: data.searchNeeded ?? false,
      architecture: data.architecture,
      designNotes: data.designNotes,
      stackProfile: data.stackProfile,
      searchQueries: data.searchQueries,
      tasks: (data.tasks || []).map(t => ({
        id: t.id,
        title: t.title,
        description: t.description,
        type: t.type ?? "build",
        status: t.status ?? "pending",
        fileTarget: t.fileTarget,
        dependencies: t.dependencies,
      })),
    };
    return { success: true, data: normalizedData };
  }
  return result as SafeParseResult<LLMPlanResponse>;
}

export function parseReviewResponse(text: string): SafeParseResult<LLMReviewResponse> {
  const result = safeParseJSON(text, llmReviewResponseSchema);
  if (result.success && result.data) {
    const data = result.data;
    const normalizedData: LLMReviewResponse = {
      summary: data.summary,
      strengths: data.strengths ?? [],
      issues: (data.issues ?? []).map(i => ({
        severity: i.severity ?? "low",
        file: i.file,
        description: i.description,
      })),
      recommendations: data.recommendations ?? [],
    };
    return { success: true, data: normalizedData };
  }
  return result as SafeParseResult<LLMReviewResponse>;
}

export function parseRefineResponse(text: string): SafeParseResult<LLMRefineResponse> {
  return safeParseJSON(text, llmRefineResponseSchema);
}

export const llmSpecialistAnalysisSchema = z.object({
  needsSpecialists: z.boolean().default(false),
  teamStrategy: z.string().optional(),
  specialists: z.array(z.object({
    name: z.string(),
    title: z.string(),
    expertise: z.array(z.string()).default([]),
    personality: z.string().optional(),
    catchphrase: z.string().optional(),
    reasoning: z.string().optional(),
  })).default([]),
});

export const llmBusinessCaseSchema = z.object({
  appName: z.string().default("Untitled App"),
  tagline: z.string().optional(),
  problemStatement: z.string().optional(),
  targetAudience: z.string().default("General users"),
  valueProposition: z.string().default("Solves user needs"),
  industry: z.string().optional(),
  competitors: z.array(z.string()).default([]),
  differentiators: z.array(z.string()).default([]),
  coreFeatures: z.array(z.string()).default([]),
  futureFeatures: z.array(z.string()).default([]),
  techStack: z.array(z.string()).default(["React", "TypeScript"]),
  monetization: z.string().optional(),
  pricingModel: z.string().optional(),
});

export const llmDiscussionMessageSchema = z.object({
  personaId: z.string().optional(),
  content: z.string(),
  type: z.string().default("opinion"),
  timestamp: z.number().optional(),
});
export const llmDiscussionMessagesSchema = z.array(llmDiscussionMessageSchema);

export const llmTopicSuggestionsSchema = z.array(z.string());

export const llmSearchQueriesSchema = z.array(z.string());

export const llmKBProcessedEntrySchema = z.object({
  title: z.string(),
  content: z.string(),
  summary: z.string().optional(),
  relevanceScore: z.number().optional(),
  keyInsights: z.array(z.string()).optional(),
  applicability: z.string().optional(),
});
export const llmKBProcessedEntriesSchema = z.array(llmKBProcessedEntrySchema);

export const llmProductionPlanSchema = z.object({
  summary: z.string().optional(),
  architecture: z.string().optional(),
  qualityProfile: z.enum(["prototype", "demo", "production"]).default("demo"),
  designNotes: z.string().optional(),
  searchNeeded: z.boolean().default(false),
  searchQueries: z.array(z.string()).optional(),
  files: z.array(z.object({
    path: z.string(),
    purpose: z.string().optional(),
    type: z.string().default("component"),
    dependencies: z.array(z.string()).default([]),
  })).default([]),
  testPlan: z.array(z.object({
    file: z.string(),
    tests: z.array(z.string()),
  })).default([]),
});

export const llmMultiPassPlanSchema = z.object({
  components: z.array(z.string()).default([]),
  stateManagement: z.string().default(""),
  dataFlow: z.string().default(""),
  uiStructure: z.string().default(""),
  keyFeatures: z.array(z.string()).default([]),
});

export const llmMultiPassReviewSchema = z.object({
  findings: z.array(z.object({
    type: z.enum(["bug", "missing-feature", "ux-issue", "code-quality"]).default("code-quality"),
    severity: z.enum(["critical", "major", "minor"]).default("minor"),
    description: z.string().default(""),
    suggestedFix: z.string().default(""),
    lineReference: z.string().optional(),
  })).default([]),
  overallScore: z.number().min(0).max(100).default(0),
});

export const llmContinuousPlanSchema = z.object({
  action: z.string().default("Improve application based on current state"),
  type: z.enum(["feature", "fix", "refactor", "docs", "test"]).default("feature"),
  prompt: z.string().optional(),
  reasoning: z.string().optional(),
});

export const llmContinuousValidationSchema = z.object({
  score: z.number().min(1).max(10).default(7),
  issues: z.array(z.string()).default([]),
  suggestions: z.array(z.string()).default([]),
  summary: z.string().default("Code reviewed"),
});

export const llmContinuousDocSchema = z.object({
  description: z.string().optional(),
  features: z.array(z.string()).default([]),
  techStack: z.array(z.string()).default([]),
});

export const llmContinuousDecisionSchema = z.object({
  continue: z.boolean().default(true),
  reason: z.string().default("Continuing to improve the project"),
  nextFocus: z.string().optional(),
});

export const llmAnalyticsInsightSchema = z.object({
  type: z.string().default("recommendation"),
  title: z.string(),
  description: z.string(),
  actionable: z.boolean().default(true),
  priority: z.string().default("medium"),
});
export const llmAnalyticsInsightsSchema = z.array(llmAnalyticsInsightSchema);

export type LLMSpecialistAnalysis = z.infer<typeof llmSpecialistAnalysisSchema>;
export type LLMBusinessCase = z.infer<typeof llmBusinessCaseSchema>;
export type LLMDiscussionMessage = z.infer<typeof llmDiscussionMessageSchema>;
export type LLMProductionPlan = z.infer<typeof llmProductionPlanSchema>;
export type LLMMultiPassPlan = z.infer<typeof llmMultiPassPlanSchema>;
export type LLMMultiPassReview = z.infer<typeof llmMultiPassReviewSchema>;
export type LLMContinuousPlan = z.infer<typeof llmContinuousPlanSchema>;
export type LLMContinuousValidation = z.infer<typeof llmContinuousValidationSchema>;
export type LLMContinuousDoc = z.infer<typeof llmContinuousDocSchema>;
export type LLMContinuousDecision = z.infer<typeof llmContinuousDecisionSchema>;
export type LLMAnalyticsInsight = z.infer<typeof llmAnalyticsInsightSchema>;

export const llmTaskPlanStepSchema = z.object({
  order: z.number(),
  title: z.string(),
  description: z.string(),
  fileTargets: z.array(z.string()).default([]),
  codeHints: z.string().optional(),
});

export const llmTaskPlanResponseSchema = z.object({
  summary: z.string(),
  approach: z.string(),
  steps: z.array(llmTaskPlanStepSchema).default([]),
  dependencies: z.array(z.string()).default([]),
  estimatedComplexity: z.enum(["low", "medium", "high"]).default("medium"),
  risks: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(z.string()).default([]),
});

export type LLMTaskPlanStep = z.infer<typeof llmTaskPlanStepSchema>;
export type LLMTaskPlanResponse = z.infer<typeof llmTaskPlanResponseSchema>;

export const llmCodeReviewFindingSchema = z.object({
  severity: z.enum(["critical", "warning", "suggestion", "praise"]).default("suggestion"),
  category: z.enum([
    "bug",
    "security",
    "performance",
    "accessibility",
    "best-practice",
    "error-handling",
    "style",
    "architecture",
  ]).default("best-practice"),
  title: z.string().default("Untitled finding"),
  description: z.string().default(""),
  file: z.string().nullable().optional(),
  line: z.number().nullable().optional(),
  codeSnippet: z.string().nullable().optional(),
  suggestion: z.string().nullable().optional(),
  autoFixAvailable: z.boolean().default(false),
});

export const llmCodeReviewResponseSchema = z.object({
  findings: z.array(llmCodeReviewFindingSchema).default([]),
  summary: z.string().default("Review completed."),
  score: z.preprocess(
    (v) => (typeof v === "number" ? v : null),
    z.number().nullable(),
  ),
});

export type LLMCodeReviewFinding = z.infer<typeof llmCodeReviewFindingSchema>;
export type LLMCodeReviewResponse = z.infer<typeof llmCodeReviewResponseSchema>;
