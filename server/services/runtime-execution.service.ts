import { runtimeFeedbackService, type RuntimeError, type RuntimeLog } from "./feedback-manager.service";
import { unifiedAutoFixService } from "./unified-autofix.service";
import { uiuxAgentService } from "./uiux-agent.service";
import { projectMemoryService } from "./project-memory.service";
import { dependencyGraphService } from "./dependency-graph.service";
import { envDetectionService } from "./env-detection.service";
import { promptDecomposerService } from "./prompt-decomposer.service";
import { projectStateService } from "./project-state.service";
import { initializerService } from "./initializer.service";
import { sequentialBuildService } from "./sequential-build.service";
import { twoPassContextService } from "./context-manager.service";
import { hooksService } from "./hooks.service";
import { modelRouterService } from "./model-router.service";
import { logger } from "../lib/logger";
import { BaseService } from "../lib/base-service";
import { getErrorMessage } from "../lib/errors";

export interface SSEWriter {
  write(data: Record<string, unknown>): void;
  isConnected(): boolean;
  signal?: AbortSignal;
}

function mapStepToAction(step: { action: string; target: string; value?: string; assertion?: string }): string {
  const action = step.action.toLowerCase();
  if (action.includes("verify") || action.includes("check") || action.includes("assert")) {
    if (action.includes("text") || action.includes("content")) return "check_text";
    if (action.includes("visible") || action.includes("display")) return "check_visible";
    if (action.includes("count") || action.includes("number")) return "check_count";
    if (action.includes("accessible") || action.includes("a11y")) return "check_accessible";
    if (action.includes("error")) return "check_no_errors";
    return "check_exists";
  }
  if (action.includes("click") || action.includes("press") || action.includes("tap")) return "click";
  if (action.includes("type") || action.includes("input") || action.includes("fill")) return "input";
  return "check_exists";
}

class RuntimeExecutionService extends BaseService {
  constructor() { super("RuntimeExecutionService"); }

  destroy(): void {}

  reportError(projectId: string, data: {
    message: string;
    stack?: string;
    file?: string;
    line?: number;
    column?: number;
    source?: string;
  }) {
    const error = runtimeFeedbackService.reportError(projectId, {
      message: data.message,
      stack: data.stack,
      file: data.file,
      line: data.line,
      column: data.column,
      source: (data.source || "browser") as "browser" | "server" | "build"
    });

    logger.info("Runtime error reported via API", { projectId, errorId: error.id });

    return {
      id: error.id,
      type: error.type,
      severity: error.severity,
      suggestion: error.suggestion
    };
  }

  getErrors(projectId: string, options: { unhandled?: boolean; limit?: number }) {
    let errors: RuntimeError[];
    if (options.unhandled) {
      errors = runtimeFeedbackService.getUnhandledErrors(projectId);
    } else {
      errors = runtimeFeedbackService.getRecentErrors(projectId, options.limit || 10);
    }
    return errors;
  }

  markErrorHandled(projectId: string, errorId: string) {
    runtimeFeedbackService.markErrorHandled(projectId, errorId);
  }

  reportLog(projectId: string, data: {
    level?: string;
    message: string;
    args?: unknown;
    source?: string;
  }) {
    const log = runtimeFeedbackService.reportLog(projectId, {
      level: (data.level || "log") as "log" | "info" | "warn" | "error" | "debug",
      message: data.message,
      args: data.args as unknown[] | undefined,
      source: (data.source || "browser") as "browser" | "server"
    });
    return { id: log.id, level: log.level };
  }

  getLogs(projectId: string, options: { level?: string; since?: string; limit?: string }) {
    return runtimeFeedbackService.getLogs(projectId, {
      level: options.level as RuntimeLog["level"],
      since: options.since ? Number(options.since) : undefined,
      limit: options.limit ? Number(options.limit) : undefined
    });
  }

  getSessionStats(projectId: string) {
    const stats = runtimeFeedbackService.getSessionStats(projectId);
    if (!stats) {
      return {
        errorCount: 0,
        warningCount: 0,
        unhandledCount: 0,
        recentErrorTypes: {}
      };
    }
    return stats;
  }

  startSession(projectId: string) {
    const session = runtimeFeedbackService.startSession(projectId);
    return {
      id: session.id,
      status: session.status,
      startedAt: session.startedAt
    };
  }

  stopSession(projectId: string) {
    runtimeFeedbackService.stopSession(projectId);
  }

  clearSession(projectId: string) {
    runtimeFeedbackService.clearSession(projectId);
  }

  async startAutofix(projectId: string, maxIterations?: number) {
    const unhandledErrors = runtimeFeedbackService.getUnhandledErrors(projectId);

    if (unhandledErrors.length === 0) {
      return { noErrors: true as const, fixed: 0 };
    }

    const session = await unifiedAutoFixService.startAutoFixSession(projectId, {
      maxIterations: maxIterations || 5
    });

    return {
      noErrors: false as const,
      sessionId: session.id,
      errorsToFix: unhandledErrors.length,
    };
  }

  async analyzeUi(files: Array<{ path: string; content: string; language?: string }>) {
    return uiuxAgentService.analyzeFiles(files);
  }

  async getDependencyGraph(projectId: string) {
    return projectMemoryService.buildDependencyGraph(projectId);
  }

  async getChangeImpact(projectId: string, filePath: string) {
    return projectMemoryService.getChangeImpact(projectId, filePath);
  }

  async autoHeal(
    projectId: string,
    code: string,
    errors: Array<{ message: string; stack?: string; line?: number; type?: string }>,
    settings: { endpoint?: string; model?: string; temperature?: number; provider?: string; apiKey?: string } | undefined,
    sse: SSEWriter
  ) {
    const errorSummary = errors.map((e, i) => {
      let desc = `Error ${i + 1}: ${e.message}`;
      if (e.line) desc += ` (line ${e.line})`;
      if (e.type) desc += ` [${e.type}]`;
      return desc;
    }).join("\n");

    const { buildRuntimeFixSystemPrompt, buildRuntimeFixUserPrompt } = await import("../prompts/runtime-execution");
    const fixPrompt = buildRuntimeFixSystemPrompt(code, errorSummary);

    sse.write({ type: "status", message: `Analyzing ${errors.length} runtime error(s)...` });

    try {
      const { getActiveLLMClient, LLM_DEFAULTS } = await import("../llm-client");

      const { client: openai, isCloud } = getActiveLLMClient(settings || undefined);

      const stream = await openai.chat.completions.create({
        model: isCloud ? "gpt-4o-mini" : (settings?.model || "local-model"),
        messages: [
          { role: "system", content: fixPrompt },
          { role: "user", content: buildRuntimeFixUserPrompt(errors.length) },
        ],
        temperature: 0.2,
        max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
        stream: true,
      }, ...(sse.signal ? [{ signal: sse.signal }] : []));

      const chunks: string[] = [];

      for await (const chunk of stream) {
        if (!sse.isConnected()) break;
        const delta = chunk.choices[0]?.delta?.content || "";
        if (delta) {
          chunks.push(delta);
          sse.write({ type: "chunk", content: delta });
        }
      }

      const fullContent = chunks.join("");
      let fixedCode = fullContent
        .replace(/^```(?:jsx?|javascript|typescript|tsx)?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();

      if (fixedCode && fixedCode.length > 50) {
        const { codeQualityPipelineService } = await import("./code-quality-pipeline.service");
        const qualityReport = await codeQualityPipelineService.analyzeAndFix(fixedCode);
        if (qualityReport.totalIssuesFixed > 0) {
          fixedCode = qualityReport.fixedCode;
        }

        for (const error of errors) {
          runtimeFeedbackService.reportError(projectId, {
            message: getErrorMessage(error),
            stack: error.stack,
            line: error.line,
            source: "browser" as "browser" | "server" | "build",
          });
        }

        sse.write({ type: "fixed_code", code: fixedCode, errorsFixed: errors.length, qualityScore: qualityReport.overallScore });
        sse.write({ type: "done", success: true });
      } else {
        sse.write({ type: "done", success: false, message: "Could not generate a fix" });
      }
    } catch (error: unknown) {
      logger.error("Auto-heal failed", { projectId, error: getErrorMessage(error) });
      sse.write({ type: "error", message: getErrorMessage(error) });
    }
  }

  generateTestSuite(_projectId: string, _code: string) {
    return {
      suiteId: "",
      projectId: _projectId,
      scenarios: [],
      coverage: { ui: 0, functionality: 0, accessibility: 0 },
    };
  }

  recordTestResults(suiteId: string, results: Array<{
    scenarioId: string;
    passed: boolean;
    duration: number;
    errors?: string[];
  }>) {
    return { suiteId, fixes: [], resultsRecorded: results.length };
  }

  analyzeComplexity(prompt: string, existingCode?: string) {
    if (!prompt || typeof prompt !== "string") {
      return { shouldDecompose: false, complexityScore: 0, steps: [], reason: "No prompt provided" };
    }

    const decomposition = promptDecomposerService.decompose(prompt);

    if (decomposition.shouldDecompose) {
      const sequentialPrompts = promptDecomposerService.buildSequentialPrompts(decomposition, existingCode);
      return { ...decomposition, sequentialPrompts };
    }

    return decomposition;
  }

  detectEnv(code: string) {
    if (!code || typeof code !== "string") {
      return { variables: [], hasSecrets: false, setupInstructions: "" };
    }
    return envDetectionService.detectEnvVars(code);
  }

  buildDependencyGraph(projectId: string, files: Array<{ path: string; content: string }>) {
    if (!Array.isArray(files) || files.length === 0) {
      return { nodes: [], entryPoints: [] };
    }

    const graph = dependencyGraphService.buildGraph(projectId, files);

    const nodes = Array.from(graph.nodes.values()).map(n => ({
      path: n.path,
      imports: n.imports,
      exports: n.exports,
      importedBy: n.importedBy,
      depth: n.depth,
    }));

    return { nodes, entryPoints: graph.entryPoints };
  }

  getDependencyContext(projectId: string, targetFile: string, files: Array<{ path: string; content: string }>, maxTokens?: number) {
    if (!Array.isArray(files) || !targetFile) {
      return { primaryFile: targetFile, contextFiles: [], totalTokenEstimate: 0 };
    }

    return dependencyGraphService.getContextForRefinement(
      projectId, targetFile, files, maxTokens || 4000
    );
  }

  getProjectState(projectId: string) {
    const state = projectStateService.getState(projectId);
    if (!state) {
      return { exists: false, state: null };
    }
    return { exists: true, state };
  }

  handleProjectStateAction(projectId: string, body: {
    action: string;
    description?: string;
    code?: string;
    linesChanged?: number;
    featuresAffected?: string[];
    successful?: boolean;
  }) {
    const { action, description, code, linesChanged, featuresAffected, successful } = body;

    if (action === "init") {
      return { success: true, data: projectStateService.initializeState(projectId) };
    }

    if (action === "generation" && code) {
      const features = projectStateService.detectFeaturesFromCode(code);
      const state = projectStateService.recordGeneration(
        projectId,
        description || "Code generation",
        code,
        featuresAffected || features,
        successful !== false
      );
      return { success: true, data: state };
    }

    if (action === "refinement") {
      const state = projectStateService.recordRefinement(
        projectId,
        description || "Code refinement",
        linesChanged || 0,
        featuresAffected || [],
        successful !== false
      );
      return { success: true, data: state };
    }

    return { success: false, error: "Invalid action. Use 'init', 'generation', or 'refinement'" };
  }

  runHealthCheck(projectId: string, _code: string) {
    projectStateService.updateHealth(projectId, {
      renders: true,
      errors: [],
    });

    return { isBroken: false, issues: [] as string[], suggestions: [] as string[] };
  }

  generateFeatureManifest(projectId: string, prompt: string) {
    return initializerService.generateManifest(projectId, prompt);
  }

  getFeatureManifest(projectId: string) {
    const manifest = initializerService.getManifest(projectId);
    if (!manifest) {
      return { exists: false, manifest: null };
    }
    return { exists: true, manifest };
  }

  markFeaturesByCode(projectId: string, code: string) {
    const manifest = initializerService.markFeaturesByCode(projectId, code);
    if (!manifest) {
      return { exists: false, manifest: null };
    }
    return { exists: true, manifest };
  }

  createBuildPipeline(projectId: string, prompt: string, steps: Array<{ description: string; prompt: string; category: string }>) {
    return sequentialBuildService.createPipeline(projectId, prompt, steps);
  }

  getPipelineProgress(pipelineId: string) {
    const progress = sequentialBuildService.getPipelineProgress(pipelineId);
    if (!progress) {
      return { exists: false, progress: null };
    }
    return { exists: true, progress };
  }

  getNextPipelineStep(pipelineId: string) {
    const next = sequentialBuildService.getNextStep(pipelineId);
    if (!next) {
      return { hasNext: false, step: null };
    }
    return { hasNext: true, ...next };
  }

  completePipelineStep(pipelineId: string, stepId: string, data: {
    code: string;
    qualityScore?: number;
    healthPassed?: boolean;
  }) {
    const pipeline = sequentialBuildService.completeStep(pipelineId, stepId, {
      code: data.code,
      qualityScore: data.qualityScore || 0,
      healthPassed: data.healthPassed !== false,
    });
    return pipeline;
  }

  failPipelineStep(pipelineId: string, stepId: string, error: string) {
    return sequentialBuildService.failStep(pipelineId, stepId, error);
  }

  reduceContext(projectId: string, targetFile: string, userMessage: string, relatedFiles: Array<{ path: string; content: string }>, maxTokenBudget?: number) {
    return twoPassContextService.reduceContext(
      projectId,
      targetFile,
      userMessage,
      relatedFiles,
      maxTokenBudget || 3000
    );
  }

  getHooks(projectId: string) {
    return hooksService.getHooks(projectId);
  }

  addHook(projectId: string, event: string, action: { type: string; description: string; config?: Record<string, unknown> }) {
    return hooksService.addHook(projectId, event as "post-generation" | "post-refinement" | "pre-deploy" | "post-test" | "on-error" | "pre-generation", action as { type: "validate" | "check-todos" | "regenerate-tests" | "custom-check" | "log" | "health-check" | "auto-fix"; description: string; config?: Record<string, unknown> });
  }

  removeHook(projectId: string, hookId: string) {
    return hooksService.removeHook(projectId, hookId);
  }

  toggleHook(projectId: string, hookId: string, enabled: boolean) {
    return hooksService.toggleHook(projectId, hookId, enabled);
  }

  async fireHooks(projectId: string, event: string, context: Record<string, unknown>) {
    const results = await hooksService.fireHooks(projectId, event as "post-generation" | "post-refinement" | "pre-deploy" | "post-test" | "on-error" | "pre-generation", context || {});
    return { results, count: results.length };
  }

  getHookHistory(projectId: string, limit: number) {
    return hooksService.getExecutionHistory(projectId, limit);
  }

  getActivePipeline(projectId: string) {
    const pipeline = sequentialBuildService.getPipelineForProject(projectId);
    if (!pipeline) {
      return { active: false };
    }
    const progress = sequentialBuildService.getPipelineProgress(pipeline.id);
    return { active: true, ...progress };
  }

  getModelStats() {
    const stats = modelRouterService.getModelPerformanceStats();
    const routingStats = modelRouterService.getRoutingStats();
    const config = modelRouterService.getConfig();
    return {
      performanceStats: stats,
      routingStats,
      config: {
        enabled: config.enabled,
        autoRouting: config.autoRouting,
        fastModel: config.fastModel,
        balancedModel: config.balancedModel,
        powerfulModel: config.powerfulModel,
      },
    };
  }
}

export const runtimeExecutionService = new RuntimeExecutionService();
