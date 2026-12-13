import { z } from "zod";

export const messageAttachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
  preview: z.string().optional(),
});

export const messageActionSchema = z.object({
  id: z.string(),
  type: z.enum([
    "terminal",
    "file_edit",
    "file_read",
    "code",
    "thinking",
    "search",
    "database",
    "refresh",
    "check",
    "error",
    "view",
    "settings",
    "message",
    "generate"
  ]),
  label: z.string().optional(),
  detail: z.string().optional(),
  status: z.enum(["pending", "running", "completed", "error"]).optional(),
});

export const messageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  timestamp: z.number(),
  attachments: z.array(messageAttachmentSchema).optional(),
  actions: z.array(messageActionSchema).optional(),
});

export type MessageAction = z.infer<typeof messageActionSchema>;

export const dataFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["text", "number", "boolean", "date", "email", "url", "textarea"]),
  required: z.boolean(),
  defaultValue: z.string().optional(),
});

export const dataEntitySchema = z.object({
  id: z.string(),
  name: z.string(),
  fields: z.array(dataFieldSchema),
});

export const dataModelSchema = z.object({
  entities: z.array(dataEntitySchema),
  enableDatabase: z.boolean(),
});

export const generatedFileSchema = z.object({
  path: z.string(),
  content: z.string(),
});

export const validationResultSchema = z.object({
  valid: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const generationMetricsSchema = z.object({
  startTime: z.number(),
  endTime: z.number().optional(),
  durationMs: z.number().optional(),
  promptLength: z.number(),
  responseLength: z.number().optional(),
  status: z.enum(["pending", "streaming", "success", "error", "retrying", "fixed", "validation_failed"]),
  errorMessage: z.string().optional(),
  retryCount: z.number().default(0),
  tokenCount: z.number().optional(),
});

export const planStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  type: z.enum(["architecture", "component", "api", "database", "styling", "testing"]),
  status: z.enum(["pending", "in_progress", "completed", "skipped"]).default("pending"),
});

// Product brief v1 contract (stored inside the existing projects.plan JSONB).
// Migration: absence means a legacy plan, still approved/built by its legacy
// rules. Newly generated plans include a draft revision. Editing increments
// version; approval records both version and canonical scope digest; buildRun
// references the exact approved revision. Superseded approvals are copied into
// briefHistory before a material edit. Project-version snapshots already
// include plan JSON, so restores retain or remove the brief with the plan.
// Progress is evidence, not an approval scope change. New criteria receive
// server-generated IDs; no destructive SQL migration is required.
export const productBriefSchema = z.object({
  version: z.number().int().positive(),
  goal: z.string().max(4000),
  targetUsers: z.array(z.string().max(500)).max(20),
  workflows: z.array(z.string().max(1000)).max(30),
  screens: z.array(z.string().max(500)).max(30),
  dataNeeds: z.array(z.string().max(1000)).max(30),
  nonGoals: z.array(z.string().max(1000)).max(30),
  states: z.object({
    empty: z.string().max(1000),
    loading: z.string().max(1000),
    error: z.string().max(1000),
    success: z.string().max(1000),
  }),
  assumptions: z.array(z.string().max(1000)).max(30),
  questions: z.array(z.string().max(1000)).max(10),
  criteria: z.array(z.object({
    id: z.string().min(1).max(100),
    outcome: z.string().min(1).max(1000),
    verification: z.enum(["machine", "manual"]),
    progress: z.enum(["pending", "passed", "failed", "blocked"]).default("pending"),
  })).max(50),
});

// Reliable-build candidates live in the canonical plan JSON until a separate
// verifier explicitly promotes them. No generated project files are changed here.
export const scopedBuildSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().uuid(),
  planId: z.string(),
  briefVersion: z.number().int().positive(),
  briefDigest: z.string(),
  scopeDigest: z.string(),
  baseDigest: z.string(),
  starter: z.object({ id: z.string(), version: z.string(), releaseSha256: z.string(), entryPath: z.string() }).optional(),
  model: z.string(),
  endpoint: z.string(),
  maxContextTokens: z.number().int(),
  maxOutputTokens: z.number().int(),
  createdAt: z.number(),
  status: z.enum(["ready", "running", "paused", "cancelled", "failed", "awaiting_verification"]),
  error: z.string().optional(),
  candidateFiles: z.array(generatedFileSchema),
  verification: z.object({
    candidateDigest: z.string(),
    briefDigest: z.string(),
    baseDigest: z.string(),
    checkedAt: z.number(),
    checks: z.array(z.object({
      id: z.string(),
      kind: z.string(),
      status: z.enum(["passed", "failed", "blocked", "skipped"]),
      message: z.string(),
    })),
    status: z.enum(["running", "passed", "failed", "blocked"]),
    attempts: z.number().int().nonnegative(),
    ownerId: z.string().uuid().optional(),
    leaseExpiresAt: z.number().optional(),
    preVersionId: z.string().optional(),
    promotedVersionId: z.string().optional(),
    promotedWorkingDigest: z.string().optional(),
  }).optional(),
  repairAttempts: z.record(z.string(), z.number().int().nonnegative()).optional(),
  steps: z.array(z.object({
    id: z.string(),
    title: z.string(),
    requirementIds: z.array(z.string()),
    allowedFiles: z.array(z.string()),
    description: z.string(),
    dependencies: z.array(z.string()),
    contextTokens: z.number().int(),
    status: z.enum(["pending", "running", "completed", "failed"]),
    error: z.string().optional(),
  })),
});

export const planSchema = z.object({
  id: z.string(),
  summary: z.string(),
  assumptions: z.array(z.string()).optional(),
  architecture: z.string().optional(),
  filePlan: z.array(z.object({
    path: z.string(),
    purpose: z.string(),
    dependencies: z.array(z.string()).optional(),
  })).optional(),
  dataModel: dataModelSchema.optional(),
  steps: z.array(planStepSchema),
  risks: z.array(z.string()).optional(),
  status: z.enum(["draft", "approved", "building", "completed", "failed"]).default("draft"),
  createdAt: z.number(),
  approvedAt: z.number().optional(),
  brief: productBriefSchema.optional(),
  scopedBuild: scopedBuildSchema.optional(),
  approvedBriefVersion: z.number().int().positive().optional(),
  approvedBriefDigest: z.string().optional(),
  buildRun: z.object({
    id: z.string(),
    briefVersion: z.number().int().positive(),
    briefDigest: z.string(),
    startedAt: z.number(),
  }).optional(),
  briefHistory: z.array(z.object({
    brief: productBriefSchema,
    approvedAt: z.number(),
    digest: z.string(),
    buildRun: z.object({
      id: z.string(),
      briefVersion: z.number().int().positive(),
      briefDigest: z.string(),
      startedAt: z.number(),
    }).optional(),
  })).optional(),
});

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  messages: z.array(messageSchema),
  generatedCode: z.string().optional(),
  generatedFiles: z.array(generatedFileSchema).optional(),
  dataModel: dataModelSchema.optional(),
  lastPrompt: z.string().optional(),
  validation: validationResultSchema.optional(),
  generationMetrics: generationMetricsSchema.optional(),
  plan: planSchema.optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const insertProjectSchema = projectSchema.omit({ id: true, createdAt: true, updatedAt: true }).extend({
  messages: z.array(messageSchema).default([]),
});
export const insertMessageSchema = messageSchema.omit({ id: true, timestamp: true });

export const llmSettingsSchema = z.object({
  endpoint: z.string().default("http://localhost:1234/v1"),
  model: z.string().default(""),
  temperature: z.number().min(0).max(2).default(0.7),
  useDualModels: z.boolean().default(true),
  plannerModel: z.string().default(""),
  plannerTemperature: z.number().min(0).max(2).default(0.3),
  builderModel: z.string().default(""),
  builderTemperature: z.number().min(0).max(2).default(0.5),
  webSearchEnabled: z.boolean().default(false),
  serperApiKey: z.string().default(""),
  productionMode: z.boolean().default(true),
  performanceProfile: z.enum(["efficiency", "balanced", "performance"]).default("balanced"),
});

export const modelConfigSchema = z.object({
  endpoint: z.string().default("http://localhost:1234/v1"),
  model: z.string().default(""),
  temperature: z.number().min(0).max(2).default(0.7),
});

export const dualModelSettingsSchema = z.object({
  mode: z.enum(["plan", "build", "auto"]).default("auto"),
  planner: modelConfigSchema.default({
    endpoint: "http://localhost:1234/v1",
    model: "",
    temperature: 0.3,
  }),
  builder: modelConfigSchema.default({
    endpoint: "http://localhost:1234/v1",
    model: "",
    temperature: 0.5,
  }),
});

export interface ModelPreset {
  id: string;
  name: string;
  role: "reasoning" | "coding" | "hybrid";
  description: string;
  strengths: string[];
  optimalTemperature: number;
  contextLength: number;
  memoryRequirementGB: number;
  instructions: string;
}

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: "ministral-3-14b-reasoning",
    name: "Ministral 3 14B Reasoning",
    role: "reasoning",
    description: "Best open-source reasoning model under 20B for multi-step planning, decomposition, and architecture",
    strengths: [
      "Multi-step reasoning and decomposition",
      "System architecture design",
      "Strategic planning and analysis",
      "Debugging and logic checking",
      "Enforcing instructions and constraints",
      "Low hallucination rate for structure"
    ],
    optimalTemperature: 0.3,
    contextLength: 32768,
    memoryRequirementGB: 12,
    instructions: "You will output a plan only, no code. Break the task into steps. Describe each file needed and its contents. Define APIs, directories, and architecture. Spell out constraints and required styles."
  },
  {
    id: "qwen3-coder-30b",
    name: "Qwen3 Coder 30B",
    role: "coding",
    description: "Currently the best open-source local coder, very close to GPT-4 levels for pure code generation",
    strengths: [
      "Multi-file project generation",
      "Code refactoring",
      "API integration",
      "Unit test writing",
      "Following structured plans exactly",
      "Production-ready output"
    ],
    optimalTemperature: 0.5,
    contextLength: 32768,
    memoryRequirementGB: 24,
    instructions: "Implement exactly what the plan specifies. Do not change the architecture. Generate only valid code; no explanations. When writing multiple files, respond in tagged blocks."
  },
  {
    id: "qwen2.5-coder-14b",
    name: "Qwen2.5 Coder 14B",
    role: "coding",
    description: "Lighter alternative coder model, excellent for code generation with lower memory footprint",
    strengths: [
      "Fast code generation",
      "Good multi-file support",
      "Efficient memory usage",
      "Strong TypeScript support",
      "Follows instructions well"
    ],
    optimalTemperature: 0.5,
    contextLength: 32768,
    memoryRequirementGB: 12,
    instructions: "Implement exactly what the plan specifies. Do not change the architecture. Generate only valid code; no explanations."
  },
  {
    id: "gpt-oss-20b",
    name: "GPT-OSS 20B",
    role: "coding",
    description: "OpenAI-like behavior with excellent tool-calling and context utilization (131k context)",
    strengths: [
      "Tool-calling patterns",
      "Following structured instructions",
      "Long context (131k tokens)",
      "Consistency across many files",
      "Excellent context utilization"
    ],
    optimalTemperature: 0.4,
    contextLength: 131072,
    memoryRequirementGB: 16,
    instructions: "Follow the plan precisely. Use consistent patterns across all files. Leverage full context for coherent multi-file output."
  }
];

export const RECOMMENDED_PAIRINGS = {
  quality: {
    planner: "ministral-3-14b-reasoning",
    builder: "qwen3-coder-30b",
    description: "Maximum quality - best reasoning + best coding",
    totalMemoryGB: 36
  },
  balanced: {
    planner: "ministral-3-14b-reasoning",
    builder: "qwen2.5-coder-14b",
    description: "Balanced - great reasoning + efficient coding",
    totalMemoryGB: 24
  },
  longContext: {
    planner: "ministral-3-14b-reasoning",
    builder: "gpt-oss-20b",
    description: "Long context projects - 131k context for large codebases",
    totalMemoryGB: 28
  }
};

export function getModelPreset(modelId: string): ModelPreset | undefined {
  return MODEL_PRESETS.find(m => m.id === modelId);
}

export function detectModelRole(modelName: string): "reasoning" | "coding" | "hybrid" {
  const lowerName = modelName.toLowerCase();
  
  if (lowerName.includes("ministral") || 
      lowerName.includes("reasoning") ||
      lowerName.includes("deepseek-r") ||
      lowerName.includes("r1") ||
      lowerName.includes("gemma-2") ||
      lowerName.includes("phi-3")) {
    return "reasoning";
  }
  
  if (lowerName.includes("coder") ||
      lowerName.includes("qwen") ||
      lowerName.includes("codellama") ||
      lowerName.includes("starcoder") ||
      lowerName.includes("deepseek-coder")) {
    return "coding";
  }
  
  return "hybrid";
}

export function getOptimalTemperature(modelName: string, role: "planner" | "builder"): number {
  const modelRole = detectModelRole(modelName);
  
  if (role === "planner") {
    return modelRole === "reasoning" ? 0.2 : 0.3;
  }
  
  return modelRole === "coding" ? 0.25 : 0.35;
}

export const productionModulesSchema = z.object({
  authentication: z.boolean().default(false),
  authorization: z.boolean().default(false),
  testing: z.boolean().default(false),
  cicd: z.boolean().default(false),
  docker: z.boolean().default(false),
  migrations: z.boolean().default(false),
  logging: z.boolean().default(false),
  errorHandling: z.boolean().default(false),
  apiDocs: z.boolean().default(false),
  envConfig: z.boolean().default(false),
  rateLimiting: z.boolean().default(false),
  caching: z.boolean().default(false),
  monitoring: z.boolean().default(false),
  billing: z.boolean().default(false),
});

export const productionTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(["saas", "marketplace", "internal", "api", "ecommerce", "content"]),
  modules: productionModulesSchema,
  baseEntities: z.array(dataEntitySchema),
  suggestedStack: z.object({
    frontend: z.string(),
    backend: z.string(),
    database: z.string(),
    hosting: z.string().optional(),
  }),
});

export type MessageAttachment = z.infer<typeof messageAttachmentSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Project = z.infer<typeof projectSchema>;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type LLMSettings = z.infer<typeof llmSettingsSchema>;
export type ModelConfig = z.infer<typeof modelConfigSchema>;
export type DualModelSettings = z.infer<typeof dualModelSettingsSchema>;
export type PlanStep = z.infer<typeof planStepSchema>;
export type Plan = z.infer<typeof planSchema>;
export type ProductBrief = z.infer<typeof productBriefSchema>;
export type DataField = z.infer<typeof dataFieldSchema>;
export type DataEntity = z.infer<typeof dataEntitySchema>;
export type DataModel = z.infer<typeof dataModelSchema>;
export type GeneratedFile = z.infer<typeof generatedFileSchema>;
export type ValidationResult = z.infer<typeof validationResultSchema>;
export type GenerationMetrics = z.infer<typeof generationMetricsSchema>;
export type ProductionModules = z.infer<typeof productionModulesSchema>;
export type ProductionTemplate = z.infer<typeof productionTemplateSchema>;

export const sseEventBaseSchema = z.object({
  type: z.string(),
  timestamp: z.number().optional(),
});

export const ssePhaseChangeEventSchema = sseEventBaseSchema.extend({
  type: z.literal("phase_change"),
  phase: z.enum(["planning", "searching", "building", "validating", "fixing", "complete", "failed"]),
  message: z.string(),
});

export const sseThinkingEventSchema = sseEventBaseSchema.extend({
  type: z.literal("thinking"),
  model: z.enum(["planner", "builder", "web_search"]),
  content: z.string(),
});

export const sseCodeChunkEventSchema = sseEventBaseSchema.extend({
  type: z.literal("code_chunk"),
  content: z.string(),
});

export const sseTaskEventSchema = sseEventBaseSchema.extend({
  type: z.enum(["task_start", "task_complete", "tasks_updated"]),
  task: z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(["pending", "in_progress", "completed", "failed"]),
  }).optional(),
  completedCount: z.number().optional(),
  totalCount: z.number().optional(),
});

export const sseCompleteEventSchema = sseEventBaseSchema.extend({
  type: z.literal("complete"),
  code: z.string().optional(),
  summary: z.string().optional(),
});

export const sseErrorEventSchema = sseEventBaseSchema.extend({
  type: z.literal("error"),
  message: z.string(),
  code: z.string().optional(),
});

export const sseEventSchema = z.union([
  ssePhaseChangeEventSchema,
  sseThinkingEventSchema,
  sseCodeChunkEventSchema,
  sseTaskEventSchema,
  sseCompleteEventSchema,
  sseErrorEventSchema,
  sseEventBaseSchema,
]);

export type SSEEvent = z.infer<typeof sseEventSchema>;
export type SSEPhaseChangeEvent = z.infer<typeof ssePhaseChangeEventSchema>;
export type SSEThinkingEvent = z.infer<typeof sseThinkingEventSchema>;
export type SSECodeChunkEvent = z.infer<typeof sseCodeChunkEventSchema>;
export type SSEErrorEvent = z.infer<typeof sseErrorEventSchema>;

export const llmProviderConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["lm-studio", "ollama", "openai-compatible"]),
  endpoint: z.string().url(),
  apiKey: z.string().optional(),
  models: z.array(z.string()).optional(),
  isDefault: z.boolean().default(false),
});

export type LLMProviderConfig = z.infer<typeof llmProviderConfigSchema>;

export const queueTelemetrySchema = z.object({
  pending: z.number(),
  active: z.number(),
  maxQueueSize: z.number(),
  utilizationPercent: z.number(),
  isOverloaded: z.boolean(),
});

export type QueueTelemetry = z.infer<typeof queueTelemetrySchema>;

/**
 * Simple token estimation (~4 chars per token).
 * Canonical implementation lives in server/lib/token-estimator.ts;
 * this copy exists so shared/client code can use it without importing
 * from the server directory.  Keep the two in sync.
 *
 * @see server/lib/token-estimator.ts — canonical estimateTokens (identical logic)
 * @see server/services/context-pruning.service.ts — enhanced BPE-style estimator with calibration
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export const CONTEXT_LIMITS = {
  small: 8192,
  medium: 32768,
  large: 65536,
  xlarge: 131072,
};

export const CONTEXT_ALLOCATION = {
  systemPrompt: 0.05,
  userMessage: 0.10,
  codeContext: 0.60,
  chatHistory: 0.15,
  outputBuffer: 0.10,
};

export const users = {} as Record<string, never>;
export type InsertUser = { username: string; password: string };
export type User = { id: string; username: string; password: string };
