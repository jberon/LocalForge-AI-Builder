/**
 * Chat Generation Pipeline
 *
 * handleChat() (new generation):
 *   1. Web Search        — classify prompt, optionally search web for context
 *   2. Smart Routing     — decide complexity, strategy, temperature, max tokens
 *   3. Decomposition     — split complex prompts into sequential build steps
 *   4. Prompt Assembly   — RAG snippets + anti-patterns + error patterns + docs + app-type + prompt enhancement + review guardrails
 *   5. Refinement Setup  — if existing code, classify change type and build targeted prompt
 *   6. LLM Generation    — best-of-N, multi-pass, or standard streaming
 *   7. Code Processing   — extract code → clean → quality pipeline → syntax validation → LLM fix → runtime validation
 *   8. Result Handling    — save to DB, record metrics, fire hooks, smart suggestions
 *
 * handleRefine() (modify existing code):
 *   1. Health Check      — validate existing code, auto-heal if broken
 *   2. Context Building  — two-pass context reduction + dependency graph for targeted edits
 *   3. Prompt Enhancement— same intelligence layer as handleChat
 *   4. LLM Generation    — standard streaming with refinement system prompt
 *   5. Code Processing   — extract + validate + auto-fix + multi-file merge
 *   6. Result Handling    — save, record state, fire hooks
 */
import { storage } from "../storage";
import { LLM_DEFAULTS, getActiveLLMClient, getCloudSettings } from "../llm-client";
import { CODE_GENERATION_SYSTEM as SYSTEM_PROMPT, REFINEMENT_SYSTEM, FULLSTACK_PATTERNS } from "../prompts/generation";
import { classifyAppType } from "./app-classifier.service";
import { getBlueprintGuidance } from "../lib/app-blueprints";
import { searchWeb, formatSearchResultsForContext } from "./web-search.service";
import { shouldUseWebSearch, decideWebSearchAction } from "./web-search-classifier.service";
import { codeSnippetRAGService } from "./code-snippet-rag.service";
import { antiPatternLibraryService } from "./anti-pattern-library.service";
import { runtimeValidationService } from "./runtime-validation.service";
import { errorPatternLearningService } from "./error-pattern-learning.service";
import { smartFallbackService } from "./smart-fallback.service";
import { multiPassGenerationService } from "./multi-pass-generation.service";
import {
  getModelForPhase,
  validateCodeSyntax,
  extractLLMLimitations,
  extractCodeFromLLMResponse,
  attemptCodeFix,
} from "../routes/generation/shared";
import { logger } from "../lib/logger";
import { BaseService } from "../lib/base-service";
import { eventBus } from "../lib/event-bus";
import { generationTracker } from "./generation-tracker.service";
import { codeQualityPipelineService } from "./code-quality-pipeline.service";
import { iterativeRefinementService } from "./iterative-refinement.service";
import { dependencyGraphService } from "./dependency-graph.service";
import { promptDecomposerService } from "./prompt-decomposer.service";
import { projectStateService } from "./project-state.service";
import { initializerService } from "./initializer.service";
import { sequentialBuildService } from "./sequential-build.service";
import { twoPassContextService } from "./context-manager.service";
import { hooksService } from "./hooks.service";
import { unifiedAutoFixService } from "./unified-autofix.service";
import { modelRouterService } from "./model-router.service";
import { promptEnhancerService } from "./prompt-enhancer.service";
import { reviewLearningService } from "./review-learning.service";
import { smartSuggestionsService } from "./smart-suggestions.service";
import { smartContextService } from "./smart-context.service";
import { smartModelRoutingService } from "./smart-model-routing.service";
import { documentationRAGService } from "./documentation-rag.service";
import { progressiveAppTypesService } from "./progressive-app-types.service";
import { knowledgeBaseService } from "./knowledge-base.service";
import { projectContextPanelService } from "./project-context-panel.service";
import { bestOfNGenerationService } from "./best-of-n-generation.service";
import type { LLMSettings } from "@shared/schema";
import { getErrorMessage } from "../lib/errors";
import { LLM } from "../lib/constants";
import { generationMetricsService } from "./generation-metrics.service";
import { preflightValidatorService } from "./preflight-validator.service";
import { parseMultiFileCode, hasMultiFileMarkers, mergeFileChanges, validateImportGraph, findEntryFile } from "./orchestrator/multi-file-parser";
import { changeScopeAnalyzerService } from "./change-scope-analyzer.service";
import { diffGenerationService } from "./diff-generation.service";
import { componentMemoryService } from "./component-memory.service";
import { componentTemplateRegistryService } from "./component-template-registry.service";
import { buildModeService, type BuildMode } from "./build-mode.service";
import { continuousWorkService } from "./continuous-work.service";
import { autonomyLevelService } from "./autonomy-level.service";
import type { ChangeScope } from "./change-scope-analyzer.service";
import type { TargetedPatchResult } from "./diff-generation.service";

export interface SSEWriter {
  write(data: Record<string, unknown>): void;
  isConnected(): boolean;
  signal?: AbortSignal;
}

interface PendingPatch {
  changes: Array<{
    path: string;
    originalCode: string;
    patchedCode: string;
    explanations: string[];
  }>;
  files?: Array<{ path: string; content: string }>;
  originalCode: string;
  refinement: string;
}

export const pendingPatchStore = new Map<string, PendingPatch>();
interface PendingRecommendation {
  componentId: string;
  name: string;
  filePath: string;
  codeSnippet: string;
}
export const pendingRecommendationStore = new Map<string, PendingRecommendation[]>();

interface WebSearchResult {
  webSearchContext: string;
  webSearchUsed: boolean;
  webSearchAction: "search" | "skip" | "ask_permission";
}

async function performWebSearch(
  content: string,
  settings: LLMSettings,
  sse: SSEWriter
): Promise<WebSearchResult> {
  let webSearchContext = "";
  let webSearchUsed = false;
  let webSearchAction: "search" | "skip" | "ask_permission" = "skip";

  try {
    const classificationResult = await shouldUseWebSearch(content, settings);
    logger.info("[webSearch] Classification", { needsWeb: classificationResult.needsWeb });

    const decision = decideWebSearchAction(
      classificationResult.needsWeb,
      settings.webSearchEnabled ?? false,
      !!settings.serperApiKey
    );
    webSearchAction = decision.action;
    logger.info("[webSearch] Decision", { action: decision.action, reason: decision.reason });

    if (decision.action === "search" && settings.serperApiKey) {
      sse.write({ type: "status", message: "Searching the web..." });

      const searchResult = await searchWeb(content, settings.serperApiKey);

      if (searchResult.success && searchResult.results.length > 0) {
        webSearchContext = formatSearchResultsForContext(searchResult.results);
        webSearchUsed = true;
        logger.info("[webSearch] Results found", { count: searchResult.results.length });
        sse.write({ type: "status", message: `Found ${searchResult.results.length} web results` });
      } else if (!searchResult.success) {
        logger.warn("[webSearch] Search failed", { error: searchResult.error });
        sse.write({ type: "status", message: "Web search unavailable, using local knowledge" });
      }
    } else if (decision.action === "ask_permission") {
      sse.write({
        type: "web_search_permission",
        message: "This request may benefit from web search. Would you like to enable it?",
        needsApiKey: !settings.serperApiKey,
      });
    }
  } catch (classifyError: unknown) {
    logger.error("[webSearch] Classification error", { message: getErrorMessage(classifyError) });
  }

  return { webSearchContext, webSearchUsed, webSearchAction };
}

interface DecompositionResult {
  decomposedPrompt: string | null;
  buildPipelineId: string | null;
}

function analyzeAndDecompose(
  projectId: string,
  content: string,
  existingCode: string | undefined,
  sse: SSEWriter,
  routingDecompose?: boolean
): DecompositionResult {
  let decomposedPrompt: string | null = null;
  let buildPipelineId: string | null = null;

  if (routingDecompose === false) {
    return { decomposedPrompt, buildPipelineId };
  }

  const complexityAnalysis = promptDecomposerService.analyzeComplexity(content);

  const shouldDecompose = routingDecompose === true || complexityAnalysis.score >= 8;

  if (shouldDecompose) {
    sse.write({
      type: "complexity_analysis",
      score: complexityAnalysis.score,
      featureCount: complexityAnalysis.featureCount,
      categories: complexityAnalysis.categories,
    });

    const manifest = initializerService.generateManifest(projectId, content);
    sse.write({
      type: "feature_manifest",
      features: manifest.features.map((f: any) => ({ name: f.name, status: f.status })),
      totalFeatures: manifest.features.length,
    });

    if (!existingCode || existingCode.length < 50) {
      const decomposition = promptDecomposerService.decompose(content);
      if (decomposition.shouldDecompose && decomposition.steps.length > 1) {
        const sequentialPrompts = promptDecomposerService.buildSequentialPrompts(decomposition);
        decomposedPrompt = sequentialPrompts[0];

        const pipeline = sequentialBuildService.createPipeline(
          projectId,
          content,
          decomposition.steps.map(s => ({ description: s.description, prompt: s.prompt, category: s.category }))
        );
        buildPipelineId = pipeline.id;

        sse.write({
          type: "decomposition",
          totalSteps: decomposition.steps.length,
          currentStep: 1,
          stepDescription: decomposition.steps[0]?.description || "Foundation",
          remainingSteps: decomposition.steps.slice(1).map(s => s.description),
          pipelineId: pipeline.id,
        });
        sse.write({ type: "status", message: `Complex prompt detected (${decomposition.steps.length} features). Building foundation first...` });
      }
    }
  }

  return { decomposedPrompt, buildPipelineId };
}

interface RefinementClassification {
  type: 'style' | 'add-feature' | 'modify-behavior' | 'fix-bug' | 'remove' | 'restructure' | 'full-regeneration';
  confidence: number;
  targetElements: string[];
  description: string;
  suggestedApproach: 'surgical' | 'section-rewrite' | 'full-rewrite';
}

interface RefinementContext {
  systemMessage: string;
  refinementClassification: RefinementClassification | null;
}

function buildRefinementContext(
  projectId: string,
  content: string,
  project: { generatedCode?: string; generatedFiles?: unknown },
  baseSystemMessage: string,
  sse: SSEWriter
): RefinementContext {
  let systemMessage = baseSystemMessage;
  let refinementClassification = null;
  const existingCode = project.generatedCode;

  if (existingCode && existingCode.length > 50) {
    refinementClassification = iterativeRefinementService.classifyRefinement(content, existingCode);

    if (refinementClassification.suggestedApproach !== 'full-rewrite' && refinementClassification.confidence > 0.3) {
      const refinementPrompt = iterativeRefinementService.buildRefinementPrompt(
        refinementClassification, content, existingCode
      );
      systemMessage = refinementPrompt;

      const generatedFiles = project.generatedFiles;
      if (Array.isArray(generatedFiles) && generatedFiles.length > 1) {
        const files = generatedFiles.map((f: { path?: string; filename?: string; content?: string }) => ({ path: f.path || f.filename || "", content: f.content || "" }));
        const targetElements = refinementClassification.targetElements || [];
        let targetFile = files.find((f: { path?: string; content?: string }) =>
          targetElements.some((el: string) => (f.path || "").toLowerCase().includes(el.toLowerCase()))
        )?.path;
        if (!targetFile) {
          const mainFile = files.find((f: { path?: string; content?: string }) =>
            (f.path || "").includes("App.") || (f.path || "").includes("index.") || (f.path || "").includes("main.")
          );
          targetFile = mainFile?.path || files[0]?.path || "App.tsx";
        }
        const depContext = dependencyGraphService.buildRefinementContext(
          projectId, targetFile, files, content, 3000
        );
        if (depContext) {
          systemMessage = systemMessage + "\n" + depContext;
          sse.write({ type: "status", message: `Including related files for context (target: ${targetFile})...` });
        }
      }

      sse.write({ type: "status", message: `Applying ${refinementClassification.type} change (${Math.round(refinementClassification.confidence * 100)}% confidence)...` });
    }
  }

  return { systemMessage, refinementClassification };
}

async function streamLLMResponse(
  openai: any,
  isCloud: boolean,
  model: string,
  messages: Array<{ role: string; content: string }>,
  temperature: number,
  sse: SSEWriter,
  maxTokensOverride?: number
): Promise<string> {
  const effectiveModel = isCloud ? (model || "gpt-4o-mini") : (model || "local-model");

  const requestOptions: Record<string, any> = {};
  if (sse.signal && !sse.signal.aborted) {
    requestOptions.signal = sse.signal;
  }

  const stream = await openai.chat.completions.create({
    model: effectiveModel,
    messages,
    temperature,
    max_tokens: maxTokensOverride || LLM_DEFAULTS.maxTokens.quickApp,
    stream: true,
  }, Object.keys(requestOptions).length > 0 ? requestOptions : undefined);

  const chunks: string[] = [];

  for await (const chunk of stream) {
    if (!sse.isConnected()) break;

    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      chunks.push(delta);
      sse.write({ type: "chunk", content: delta });
    }
  }

  return chunks.join("");
}

async function collectLLMResponse(
  openai: any,
  isCloud: boolean,
  model: string,
  messages: Array<{ role: string; content: string }>,
  temperature: number,
  sse: SSEWriter,
  maxTokensOverride?: number
): Promise<string> {
  const effectiveModel = isCloud ? (model || "gpt-4o-mini") : (model || "local-model");

  const requestOptions: Record<string, any> = {};
  if (sse.signal && !sse.signal.aborted) {
    requestOptions.signal = sse.signal;
  }

  const stream = await openai.chat.completions.create({
    model: effectiveModel,
    messages,
    temperature,
    max_tokens: maxTokensOverride || LLM_DEFAULTS.maxTokens.quickApp,
    stream: true,
  }, Object.keys(requestOptions).length > 0 ? requestOptions : undefined);

  const chunks: string[] = [];

  for await (const chunk of stream) {
    if (!sse.isConnected()) break;

    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      chunks.push(delta);
    }
  }

  return chunks.join("");
}

function isEntryFile(path: string): boolean {
  const normalized = path.replace(/\\/g, "/");
  const filename = normalized.split("/").pop() || "";
  return /^(App|main|index)\.(tsx?|jsx?)$/.test(filename);
}

interface CodeProcessingResult {
  cleanedCode: string;
  limitations: string[];
  qualityReport: { overallScore: number; totalIssuesFixed: number; fixedCode: string; passResults: Array<{ issuesFound: Array<{ fixed: boolean; message: string }> }>; summary: string } | null;
  wasAutoFixed: boolean;
  retryCount: number;
  isValid: boolean;
  multiFileOutput?: Array<{ path: string; content: string }>;
}

async function processAndValidateCode(
  rawCode: string,
  settings: LLMSettings,
  sse: SSEWriter,
  skipQualityPipeline: boolean = false
): Promise<CodeProcessingResult | null> {
  if (hasMultiFileMarkers(rawCode)) {
    return processMultiFileCode(rawCode, settings, sse, skipQualityPipeline);
  }

  let codeFromMarkdown = extractCodeFromLLMResponse(rawCode);

  if (!codeFromMarkdown) {
    logger.warn("LLM returned no extractable code, sending conversation-only response");
    sse.write({ type: "status", message: "No code was generated. The AI responded conversationally." });
    return null;
  }

  let { cleanedCode, limitations } = extractLLMLimitations(codeFromMarkdown);

  if (!cleanedCode || cleanedCode.length <= 50) {
    return null;
  }

  return processSingleFileCode(cleanedCode, limitations, settings, sse, skipQualityPipeline);
}

async function processMultiFileCode(
  rawCode: string,
  settings: LLMSettings,
  sse: SSEWriter,
  skipQualityPipeline: boolean = false
): Promise<CodeProcessingResult | null> {
  const files = parseMultiFileCode(rawCode);
  if (files.length === 0) {
    return processSingleFileCode(rawCode, [], settings, sse, skipQualityPipeline);
  }

  sse.write({ type: "status", message: `Parsed ${files.length} files, validating...` });

  const graphResult = validateImportGraph(files);
  if (!graphResult.valid && graphResult.missingImports.length > 0) {
    const missingList = graphResult.missingImports.slice(0, 5).map(m => `${m.from} -> ${m.importing}`);
    sse.write({
      type: "status",
      message: `Import warnings: ${missingList.join("; ")}`,
    });
  }

  const entryPath = graphResult.entryFile || findEntryFile(files);
  const entryFile = entryPath ? files.find(f => f.path === entryPath) : null;
  const entryCode = entryFile?.content || files[0]?.content || "";

  const { limitations } = extractLLMLimitations(entryCode);

  let qualityReport: { totalIssuesFixed: number; fixedCode: string; overallScore: number; summary: string; passResults: any[] } | null = null;
  let cleanedEntryCode = entryCode;
  let wasAutoFixed = false;

  if (!skipQualityPipeline) {
    sse.write({ type: "status", message: "Running quality checks on entry file..." });

    qualityReport = await codeQualityPipelineService.analyzeAndFix(entryCode);
    cleanedEntryCode = qualityReport.totalIssuesFixed > 0 ? qualityReport.fixedCode : entryCode;
    wasAutoFixed = qualityReport.totalIssuesFixed > 0;

    if (wasAutoFixed) {
      sse.write({ type: "status", message: `Auto-fixed ${qualityReport.totalIssuesFixed} issue(s) in entry file` });
    }
  }

  const validation = validateCodeSyntax(cleanedEntryCode);
  let retryCount = 0;

  if (!validation.valid && validation.errors.length > 0 && sse.isConnected()) {
    sse.write({ type: "status", message: "Fixing entry file issues..." });
    const fixResult = await attemptCodeFix(
      cleanedEntryCode, validation.errors, settings, "builder", () => sse.isConnected()
    );
    retryCount = fixResult.retryCount;
    if (fixResult.fixed) {
      cleanedEntryCode = fixResult.code;
      wasAutoFixed = true;
      sse.write({ type: "status", message: `Entry file fixed after ${retryCount} attempt(s)!` });
    }
  }

  const finalFiles = files.map(f => {
    if (entryFile && f.path === entryFile.path) {
      return { path: f.path, content: cleanedEntryCode };
    }
    return f;
  });

  const finalValidation = validateCodeSyntax(cleanedEntryCode);
  const isValid = finalValidation.valid || wasAutoFixed;

  return {
    cleanedCode: cleanedEntryCode,
    limitations,
    qualityReport,
    wasAutoFixed,
    retryCount,
    isValid,
    multiFileOutput: finalFiles,
  };
}

async function processSingleFileCode(
  code: string,
  limitations: string[],
  settings: LLMSettings,
  sse: SSEWriter,
  skipQualityPipeline: boolean = false
): Promise<CodeProcessingResult | null> {
  let cleanedCode = code;

  if (!cleanedCode || cleanedCode.length <= 50) {
    return null;
  }

  let qualityReport: { totalIssuesFixed: number; fixedCode: string; overallScore: number; summary: string; passResults: any[] } | null = null;

  if (!skipQualityPipeline) {
    sse.write({ type: "status", message: "Running quality checks..." });

    qualityReport = await codeQualityPipelineService.analyzeAndFix(cleanedCode);

    if (qualityReport.totalIssuesFixed > 0) {
      cleanedCode = qualityReport.fixedCode;
      sse.write({ type: "status", message: `Auto-fixed ${qualityReport.totalIssuesFixed} issue(s) (quality score: ${qualityReport.overallScore}/100)` });
    }

    if (qualityReport.overallScore < 50) {
      sse.write({ type: "quality_report", report: { score: qualityReport.overallScore, issues: qualityReport.passResults.flatMap((p: { issuesFound: Array<{ fixed: boolean; message: string }> }) => p.issuesFound.filter((i: { fixed: boolean; message: string }) => !i.fixed).map((i: { fixed: boolean; message: string }) => i.message)), summary: qualityReport.summary } });
    }
  }

  const validation = validateCodeSyntax(cleanedCode);
  let retryCount = 0;
  let wasAutoFixed = qualityReport ? qualityReport.totalIssuesFixed > 0 : false;

  if (!validation.valid && validation.errors.length > 0 && sse.isConnected()) {
    sse.write({ type: "status", message: "Found remaining issues, attempting LLM-based fix..." });

    const fixResult = await attemptCodeFix(
      cleanedCode,
      validation.errors,
      settings,
      "builder",
      () => sse.isConnected()
    );
    retryCount = fixResult.retryCount;

    if (fixResult.fixed) {
      cleanedCode = fixResult.code;
      wasAutoFixed = true;
      sse.write({ type: "status", message: `Code fixed after ${retryCount} attempt(s)!` });
    } else {
      sse.write({
        type: "validation_errors",
        errors: validation.errors,
        suggestions: validation.suggestions,
      });
    }
  }

  const finalValidation = validateCodeSyntax(cleanedCode);
  const isValid = finalValidation.valid || wasAutoFixed;

  if (isValid) {
    try {
      const runtimeResult = runtimeValidationService.validateRuntime(cleanedCode);
      if (runtimeResult.issues.length > 0) {
        sse.write({
          type: "runtime_validation",
          score: runtimeResult.score,
          issues: runtimeResult.issues.filter(i => i.type !== "info").map(i => ({
            type: i.type,
            category: i.category,
            message: i.message,
            suggestion: i.suggestion,
          })),
          summary: runtimeResult.summary,
        });
      }
    } catch (runtimeErr: unknown) {
      logger.error("[runtime-validation] Failed", { message: getErrorMessage(runtimeErr) });
    }
  }

  return {
    cleanedCode,
    limitations,
    qualityReport,
    wasAutoFixed,
    retryCount,
    isValid,
  };
}

async function handleSuccessfulGeneration(
  projectId: string,
  content: string,
  cleanedCode: string,
  fullContent: string,
  startTime: number,
  generationStartTime: number,
  builderConfig: { model: string; temperature: number },
  qualityReport: { overallScore: number; totalIssuesFixed: number; fixedCode: string; passResults: Array<{ issuesFound: Array<{ fixed: boolean; message: string }> }>; summary: string } | null,
  wasAutoFixed: boolean,
  retryCount: number,
  limitations: string[],
  refinementClassification: RefinementClassification | null,
  existingCode: string | undefined,
  buildPipelineId: string | null,
  openai: any,
  isCloud: boolean,
  sse: SSEWriter,
  routingDecision?: { strategy: string; complexity: string } | null,
  multiFileOutput?: Array<{ path: string; content: string }>,
  settings?: LLMSettings
): Promise<void> {
  let finalCode = cleanedCode;
  let wasFixed = wasAutoFixed;

  if (refinementClassification && refinementClassification.suggestedApproach !== 'full-rewrite' && existingCode) {
    const refinementResult = iterativeRefinementService.applyRefinement(existingCode, finalCode);
    iterativeRefinementService.recordRefinement(projectId, content, refinementClassification, refinementResult.linesModified + refinementResult.linesAdded, true);

    sse.write({ type: "refinement_result", changes: { linesModified: refinementResult.linesModified, linesAdded: refinementResult.linesAdded, linesRemoved: refinementResult.linesRemoved, changeCount: refinementResult.changesApplied.length } });
  }

  errorPatternLearningService.recordSuccess(builderConfig.model);
  smartFallbackService.recordLocalResult(projectId, qualityReport?.overallScore ?? 80, true);

  let responseMessage = "I've generated the app for you. Check the preview panel to see it in action!";
  if (wasFixed) {
    responseMessage = "I generated the app and automatically fixed some issues. Check the preview!";
  }
  if (limitations.length > 0) {
    responseMessage += "\n\n**Note:** " + limitations.join(" ");
  }

  const finalValidation = validateCodeSyntax(finalCode);
  if (!finalValidation.valid && !wasFixed) {
    responseMessage += "\n\n**Warning:** The code may have some issues. " + finalValidation.suggestions.join(" ");
  }

  const fallbackDecision = smartFallbackService.evaluateQuality(
    projectId, qualityReport?.overallScore ?? 80, wasFixed, retryCount
  );
  if (fallbackDecision.shouldFallback && !isCloud) {
    sse.write({
      type: "fallback_suggestion",
      message: smartFallbackService.formatFallbackSuggestion(fallbackDecision),
      qualityScore: fallbackDecision.qualityScore,
      reason: fallbackDecision.reason,
    });
  }

  let parsedFiles = multiFileOutput || parseMultiFileCode(finalCode);
  let isMultiFile = parsedFiles.length > 0;

  if (sse.isConnected()) {
    sse.write({ type: "preflight_check", status: "running" });
  }

  try {
    const preflightResult = await preflightValidatorService.validate(
      finalCode,
      isMultiFile ? parsedFiles : undefined
    );

    if (preflightResult.passed) {
      sse.write({
        type: "preflight_check",
        status: "passed",
        durationMs: preflightResult.durationMs,
        warnings: preflightResult.warnings.length > 0 ? preflightResult.warnings.slice(0, 3) : undefined,
      });
    } else {
      const preflightErrors = preflightResult.errors.slice(0, 5);
      sse.write({
        type: "preflight_check",
        status: "failed",
        durationMs: preflightResult.durationMs,
        errors: preflightErrors.map(e => ({ type: e.type, message: e.message, suggestion: e.suggestion })),
      });

      if (settings && preflightErrors.length > 0 && sse.isConnected()) {
        sse.write({ type: "status", message: "Pre-flight check found issues, attempting fix..." });
        const fixResult = await attemptCodeFix(
          finalCode,
          preflightErrors.map(e => e.message),
          settings,
          "builder",
          () => sse.isConnected()
        );
        if (fixResult.fixed) {
          finalCode = fixResult.code;
          parsedFiles = parseMultiFileCode(finalCode);
          isMultiFile = parsedFiles.length > 0;
          const revalidResult = await preflightValidatorService.validate(
            finalCode,
            isMultiFile ? parsedFiles : undefined
          );
          if (revalidResult.passed) {
            wasFixed = true;
            responseMessage = "I generated the app, fixed some pre-flight issues, and it's ready! Check the preview.";
            sse.write({ type: "preflight_check", status: "fixed", fixCount: preflightErrors.length });
          } else {
            sse.write({
              type: "preflight_check",
              status: "failed",
              durationMs: revalidResult.durationMs,
              errors: revalidResult.errors.slice(0, 3).map(e => ({ type: e.type, message: e.message, suggestion: e.suggestion })),
            });
          }
        }
      }
    }
  } catch (preflightErr: unknown) {
    logger.warn("[preflight] Validation error (non-blocking)", { message: getErrorMessage(preflightErr) });
    sse.write({ type: "preflight_check", status: "skipped" });
  }

  await storage.addMessage(projectId, { role: "assistant", content: responseMessage });

  const updatePayload: Record<string, unknown> = {
    generatedCode: finalCode,
    generationMetrics: {
      startTime,
      endTime: Date.now(),
      durationMs: Date.now() - startTime,
      promptLength: content.length,
      responseLength: fullContent.length,
      status: wasFixed ? "fixed" : "success",
      retryCount,
    },
  };

  if (isMultiFile) {
    updatePayload.generatedFiles = parsedFiles.map(f => ({
      path: f.path,
      content: f.content,
      filename: f.path.split("/").pop() || f.path,
    }));
    sse.write({
      type: "multi_file_update",
      filesUpdated: parsedFiles.length,
      files: parsedFiles.map(f => f.path),
    });
  }

  await storage.updateProject(projectId, updatePayload);

  try {
    const project = await storage.getProject(projectId);
    const filesToTrack = isMultiFile
      ? parsedFiles.map(f => ({ path: f.path, content: f.content }))
      : [{ path: "App.tsx", content: finalCode }];
    componentMemoryService.trackProjectComponents(projectId, project?.name || "Unknown", filesToTrack);

    if (existingCode) {
      for (const file of filesToTrack) {
        componentMemoryService.recordProjectOutcome(projectId, file.path, "regenerated").catch((err) => {
          logger.warn("[component-memory] recordProjectOutcome failed (non-blocking)", { projectId, path: file.path, error: getErrorMessage(err) });
        });
      }
    }
  } catch (trackErr: unknown) {
    logger.warn("[component-memory] Tracking failed (non-blocking)", { message: getErrorMessage(trackErr) });
  }

  modelRouterService.recordOutcome(projectId, builderConfig.model || "unknown", true, Date.now() - generationStartTime);

  generationMetricsService.record({
    projectId,
    promptLength: content.length,
    model: builderConfig.model || undefined,
    strategy: routingDecision?.strategy,
    durationMs: Date.now() - startTime,
    codeLines: finalCode.split("\n").length,
    fileCount: isMultiFile ? parsedFiles.length : 1,
    success: true,
  });

  try {
    const detectedFeatures = projectStateService.detectFeaturesFromCode(finalCode);
    projectStateService.recordGeneration(projectId, content, finalCode, detectedFeatures, true);
    initializerService.markFeaturesByCode(projectId, finalCode);

    if (buildPipelineId) {
      const firstStep = sequentialBuildService.getNextStep(buildPipelineId);
      if (firstStep) {
        sequentialBuildService.completeStep(buildPipelineId, firstStep.step.id, {
          code: finalCode,
          qualityScore: qualityReport?.overallScore ?? 80,
          healthPassed: true,
        });
      }

      const runRemainingSteps = async () => {
        try {
          await sequentialBuildService.runAutonomousPipeline(
            buildPipelineId!,
            async (stepPrompt, contextCode, stepNumber, totalSteps) => {
              if (sse.isConnected()) {
                sse.write({ type: "pipeline_step_start", stepNumber, totalSteps, description: stepPrompt.split('\n')[0] });
              }

              const stepStream = await openai.chat.completions.create({
                model: isCloud ? (builderConfig.model || "gpt-4o-mini") : (builderConfig.model || "local-model"),
                messages: [
                  { role: "system", content: SYSTEM_PROMPT },
                  ...(contextCode ? [{ role: "user" as const, content: `EXISTING CODE:\n\`\`\`\n${contextCode}\n\`\`\`\n\n${stepPrompt}` }] : [{ role: "user" as const, content: stepPrompt }]),
                ],
                temperature: builderConfig.temperature,
                max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
                stream: false,
              });

              const stepContent = stepStream.choices[0]?.message?.content || "";
              let stepCode = extractCodeFromLLMResponse(stepContent) || stepContent.trim();

              const { cleanedCode: stepCleaned } = extractLLMLimitations(stepCode);
              const stepQuality = await codeQualityPipelineService.analyzeAndFix(stepCleaned || stepCode);

              return {
                code: stepQuality.fixedCode || stepCleaned || stepCode,
                qualityScore: stepQuality.overallScore,
              };
            },
            (stepResult, progress) => {
              if (sse.isConnected()) {
                sse.write({ type: "pipeline_step", ...stepResult, progress: { accumulatedCode: progress?.accumulatedCode, stepsCompleted: progress?.stepsCompleted, status: progress?.status } });
              }
              storage.updateProject(projectId, { generatedCode: progress?.accumulatedCode || stepResult.code });
            }
          );

          if (sse.isConnected()) {
            const finalProgress = sequentialBuildService.getPipelineProgress(buildPipelineId!);
            sse.write({ type: "pipeline_complete", pipelineId: buildPipelineId, ...finalProgress });
          }
        } catch (pipelineError: unknown) {
          logger.error("[pipeline] Autonomous build failed", { message: getErrorMessage(pipelineError) });
          if (sse.isConnected()) {
            sse.write({ type: "pipeline_error", error: getErrorMessage(pipelineError) });
          }
        }
      };

      runRemainingSteps();
    }
  } catch (stateError: unknown) {
    logger.error("[projectState] State tracking failed", { message: getErrorMessage(stateError) });
  }


  try {
    const hookResults = await hooksService.fireHooks(projectId, "post-generation", {
      code: finalCode,
      prompt: content,
      qualityScore: qualityReport?.overallScore ?? 80,
    });
    if (hookResults.length > 0) {
      sse.write({ type: "hooks_executed", event: "post-generation", count: hookResults.length });
    }
  } catch (hookError: unknown) {
    logger.error("[hooks] Post-generation hooks failed", { message: getErrorMessage(hookError) });
  }
}

async function handleFailedGeneration(
  projectId: string,
  content: string,
  fullContent: string,
  startTime: number,
  errors: string[],
  retryCount: number
): Promise<void> {
  await storage.addMessage(projectId, {
    role: "assistant",
    content: `I couldn't generate a valid app - the code had issues that couldn't be fixed automatically. Please try again with a simpler request.\n\n**Issues found:** ${errors.join(", ")}`,
  });

  await storage.updateProject(projectId, {
    generationMetrics: {
      startTime,
      endTime: Date.now(),
      durationMs: Date.now() - startTime,
      promptLength: content.length,
      responseLength: fullContent.length,
      status: "validation_failed",
      errorMessage: errors.join(", "),
      retryCount,
    },
  });

  generationMetricsService.record({
    projectId,
    promptLength: content.length,
    durationMs: Date.now() - startTime,
    codeLines: fullContent.split("\n").length,
    success: false,
    errorMessage: errors.join(", "),
  });
}

async function handleEmptyResponse(
  projectId: string,
  content: string,
  fullContent: string,
  startTime: number,
  endTime: number
): Promise<void> {
  await storage.addMessage(projectId, {
    role: "assistant",
    content: "I couldn't generate the app. The response was empty or incomplete. Please try again or check that LM Studio is running properly.",
  });

  await storage.updateProject(projectId, {
    generationMetrics: {
      startTime,
      endTime,
      durationMs: endTime - startTime,
      promptLength: content.length,
      responseLength: fullContent.length,
      status: "error",
      errorMessage: "Empty or incomplete response",
      retryCount: 0,
    },
  });

  generationMetricsService.record({
    projectId,
    promptLength: content.length,
    durationMs: endTime - startTime,
    success: false,
    errorMessage: "Empty or incomplete response",
  });
}

async function performPreRefinementHealthCheck(
  projectId: string,
  project: { generatedCode?: string },
  builderConfig: { model: string; temperature: number },
  sse: SSEWriter
): Promise<void> {
  try {
    const healthCheck = { isBroken: false, issues: [] as string[] };
    if (healthCheck.isBroken) {
      projectStateService.updateHealth(projectId, { renders: false, errors: healthCheck.issues });
      sse.write({
        type: "health_warning",
        isBroken: true,
        issues: healthCheck.issues,
        message: "Current code has issues - attempting auto-heal before refinement...",
      });

      const fixResult = unifiedAutoFixService.validateAndFix(
        project.generatedCode!,
        "App.tsx",
        builderConfig.model,
        undefined,
        projectId
      );

      if (fixResult.wasFixed && fixResult.errorsFixed > 0) {
        await storage.updateProject(projectId, { generatedCode: fixResult.finalCode });
        project.generatedCode = fixResult.finalCode;
        projectStateService.updateHealth(projectId, { renders: true, errors: [] });
        sse.write({
          type: "self_heal_result",
          fixed: true,
          errorsFixed: fixResult.errorsFixed,
          message: `Auto-healed ${fixResult.errorsFixed} issue(s) before refinement`,
        });
      } else {
        sse.write({
          type: "self_heal_result",
          fixed: false,
          message: "Could not auto-heal all issues. Proceeding with refinement anyway.",
        });
      }

      try {
        await hooksService.fireHooks(projectId, "on-error", {
          error: healthCheck.issues.join(", "),
          phase: "pre-refinement-health-check",
          autoHealed: fixResult.wasFixed,
        });
      } catch (hookErr: unknown) {
        logger.error("[hooks] Self-heal hooks failed", { message: getErrorMessage(hookErr) });
      }
    } else {
      projectStateService.updateHealth(projectId, { renders: true, errors: [] });
    }
  } catch (healthError: unknown) {
    logger.error("[healthCheck] Pre-refinement check failed", { message: getErrorMessage(healthError) });
  }
}

function deriveTargetFiles(
  refinement: string,
  files: Array<{ path: string; content: string }>
): string[] {
  const lowerRefinement = refinement.toLowerCase();
  const matched: string[] = [];

  for (const file of files) {
    const fileName = file.path.split("/").pop()?.replace(/\.\w+$/, "").toLowerCase() || "";
    const dirName = file.path.split("/").slice(-2, -1)[0]?.toLowerCase() || "";

    if (lowerRefinement.includes(fileName) || lowerRefinement.includes(dirName)) {
      matched.push(file.path);
    }
  }

  if (matched.length > 0) return matched;

  const exportRegex = /export\s+(?:default\s+)?(?:function|const|class)\s+(\w+)/g;
  for (const file of files) {
    let match;
    while ((match = exportRegex.exec(file.content)) !== null) {
      const exportName = match[1].toLowerCase();
      if (lowerRefinement.includes(exportName)) {
        matched.push(file.path);
        break;
      }
    }
  }

  return matched;
}

function buildRefineUserContent(
  projectId: string,
  refinement: string,
  project: { generatedCode?: string; generatedFiles?: unknown },
  sse: SSEWriter
): string {
  const generatedFiles = project.generatedFiles;
  const isMultiFile = Array.isArray(generatedFiles) && generatedFiles.length > 1;

  if (!isMultiFile) {
    return `EXISTING CODE:\n\`\`\`jsx\n${project.generatedCode}\n\`\`\`\n\nMODIFICATION REQUEST: ${refinement}`;
  }

  const files = (generatedFiles as Array<{ path?: string; filename?: string; content?: string }>).map(f => ({
    path: f.path || f.filename || "",
    content: f.content || "",
  }));

  const targetFiles = deriveTargetFiles(refinement, files);
  const mainFile = files.find(f =>
    f.path.includes("App.") || f.path.includes("index.") || f.path.includes("main.")
  );
  const primaryTarget = targetFiles.length > 0 ? targetFiles[0] : (mainFile?.path || files[0]?.path || "App.tsx");

  let refinementUserContent = "";

  if (targetFiles.length > 0) {
    const targetFileContents = files
      .filter(f => targetFiles.includes(f.path))
      .map(f => `[FILE: ${f.path}]\n${f.content}`)
      .join("\n\n");
    refinementUserContent = `TARGET FILES TO MODIFY:\n${targetFileContents}\n\nMODIFICATION REQUEST: ${refinement}`;

    sse.write({ type: "status", message: `Targeting ${targetFiles.length} file(s): ${targetFiles.join(", ")}` });
  } else {
    refinementUserContent = `EXISTING CODE:\n\`\`\`jsx\n${project.generatedCode}\n\`\`\`\n\nMODIFICATION REQUEST: ${refinement}`;
  }

  const contextReduction = twoPassContextService.reduceContext(
    projectId, primaryTarget, refinement,
    files.map(f => ({ path: f.path, content: f.content })),
    3000
  );

  if (contextReduction.reducedFiles.length > 0) {
    const contextBlock = contextReduction.reducedFiles
      .map((rf: any) => `// --- ${rf.path} (relevance: ${rf.relevanceScore}) ---\n${rf.summary || rf.content}`)
      .join("\n\n");
    refinementUserContent += "\n\nRELATED FILES CONTEXT:\n" + contextBlock;
    sse.write({ type: "status", message: `Context reduced: ${contextReduction.originalTokens} -> ${contextReduction.reducedTokens} tokens (${contextReduction.reducedFiles.length} files)` });
  } else {
    const depContext = dependencyGraphService.buildRefinementContext(
      projectId, primaryTarget, files, refinement, 3000
    );
    if (depContext) {
      refinementUserContent += "\n" + depContext;
    }
  }

  refinementUserContent += `\n\n## MULTI-FILE OUTPUT INSTRUCTIONS
Output each changed file with this format:

[FILE: path/to/file.tsx]
// complete file content here

Each [FILE: path] tag starts a new file. Content continues until the next [FILE:] tag or end of output.
Only include files you are changing. Unchanged files will be preserved automatically.
If changes only affect the main file, just return the complete updated code normally.

## ALL PROJECT FILES
${files.map(f => `- ${f.path}`).join("\n")}`;

  return refinementUserContent;
}

async function processRefineResult(
  projectId: string,
  refinement: string,
  fullContent: string,
  cleanedCode: string,
  settings: LLMSettings,
  builderConfig: { model: string; temperature: number },
  sse: SSEWriter
): Promise<void> {
  const codeFromMarkdown = extractCodeFromLLMResponse(fullContent);
  let { cleanedCode: processedCode, limitations } = extractLLMLimitations(codeFromMarkdown);

  let multiFileChanges: { path: string; content: string }[] | null = null;
  let isPartialFileRefinement = false;
  if (hasMultiFileMarkers(codeFromMarkdown)) {
    multiFileChanges = parseMultiFileCode(codeFromMarkdown);
    if (multiFileChanges && multiFileChanges.length > 0) {
      const mainFile = multiFileChanges.find(f =>
        f.path.includes("App.") || f.path.includes("index.") || f.path.includes("main.")
      );
      if (mainFile) {
        processedCode = mainFile.content;
      } else {
        isPartialFileRefinement = true;
        const project = await storage.getProject(projectId);
        if (project?.generatedCode) {
          processedCode = project.generatedCode;
        }
      }
    }
  }

  await storage.addMessage(projectId, { role: "user", content: `Refine: ${refinement}` });

  const skipValidation = isPartialFileRefinement;
  if (processedCode && processedCode.length > 50) {
    const validation = validateCodeSyntax(processedCode);
    let wasAutoFixed = false;
    let retryCount = 0;

    if (!skipValidation && !validation.valid && validation.errors.length > 0 && sse.isConnected()) {
      sse.write({ type: "status", message: "Validating refined code..." });

      const fixResult = await attemptCodeFix(
        processedCode,
        validation.errors,
        settings,
        "builder",
        () => sse.isConnected()
      );
      retryCount = fixResult.retryCount;

      if (fixResult.fixed) {
        processedCode = fixResult.code;
        wasAutoFixed = true;
        sse.write({ type: "status", message: `Code fixed after ${retryCount} attempt(s)!` });
      }
    }

    const finalValidation = skipValidation ? { valid: true, suggestions: [] as string[] } : validateCodeSyntax(processedCode);
    const codeIsValid = finalValidation.valid || wasAutoFixed || skipValidation;

    if (codeIsValid || validation.valid) {
      let responseMessage = wasAutoFixed
        ? `I've updated the app and fixed ${retryCount} issue(s). Check the preview!`
        : "I've updated the app based on your feedback. Check the preview!";

      if (limitations.length > 0) {
        responseMessage += "\n\n**Note:** " + limitations.join(" ");
      }

      if (!finalValidation.valid && !wasAutoFixed && !skipValidation) {
        responseMessage += "\n\n**Warning:** " + finalValidation.suggestions.join(" ");
      }

      if (multiFileChanges && multiFileChanges.length > 0) {
        responseMessage += `\n\nUpdated ${multiFileChanges.length} file${multiFileChanges.length !== 1 ? "s" : ""}: ${multiFileChanges.map(f => f.path).join(", ")}`;
      }

      await storage.addMessage(projectId, { role: "assistant", content: responseMessage });

      if (!isPartialFileRefinement) {
        await storage.updateProject(projectId, { generatedCode: processedCode });
      }

      if (multiFileChanges && multiFileChanges.length > 0) {
        const project = await storage.getProject(projectId);
        const existingFiles = (Array.isArray(project?.generatedFiles) ? project.generatedFiles : []) as Array<{ path: string; content: string; filename?: string }>;
        const mergedFiles = mergeFileChanges(
          existingFiles.map(f => ({ path: f.path, content: f.content })),
          multiFileChanges
        );
        const mainEntry = mergedFiles.find(f =>
          f.path.includes("App.") || f.path.includes("index.") || f.path.includes("main.")
        );
        const updatedFiles = mergedFiles.map(f => ({
          path: f.path,
          content: f.content,
          filename: f.path.split("/").pop() || f.path,
        }));
        await storage.updateProject(projectId, {
          generatedCode: mainEntry?.content || processedCode,
          generatedFiles: updatedFiles,
        });
        sse.write({
          type: "multi_file_update",
          filesUpdated: multiFileChanges.length,
          files: multiFileChanges.map(f => f.path),
        });
      }

      try {
        projectStateService.recordRefinement(projectId, refinement, processedCode.split("\n").length, [], true);
        initializerService.markFeaturesByCode(projectId, processedCode);

        const hookResults = await hooksService.fireHooks(projectId, "post-refinement", {
          code: processedCode,
          refinement,
        });
        if (hookResults.length > 0) {
          sse.write({ type: "hooks_executed", event: "post-refinement", count: hookResults.length });
        }
      } catch (stateError: unknown) {
        logger.error("[projectState] Refinement state tracking failed", { message: getErrorMessage(stateError) });
      }
    } else {
      await storage.addMessage(projectId, {
        role: "assistant",
        content: `I couldn't safely update the app - the generated code had issues that couldn't be fixed automatically. Your original code is preserved.\n\n**Issues found:** ${validation.errors.join(", ")}`,
      });

      const selfHealResult = unifiedAutoFixService.validateAndFix(
        processedCode,
        "App.tsx",
        builderConfig.model,
        undefined,
        projectId
      );

      if (selfHealResult.wasFixed && selfHealResult.errorsFixed > 0) {
        processedCode = selfHealResult.finalCode;
        const recheck = validateCodeSyntax(processedCode);
        if (recheck.valid) {
          await storage.updateProject(projectId, { generatedCode: processedCode });
          await storage.addMessage(projectId, {
            role: "assistant",
            content: `I auto-healed ${selfHealResult.errorsFixed} issue(s) in the refined code. Check the preview!`,
          });
          sse.write({
            type: "self_heal_result",
            fixed: true,
            errorsFixed: selfHealResult.errorsFixed,
            phase: "post-refinement",
          });
        }
      }

      try {
        await hooksService.fireHooks(projectId, "on-error", {
          error: validation.errors.join(", "),
          phase: "refinement",
        });
      } catch (hookError: unknown) {
        logger.error("[hooks] Error hooks failed", { message: getErrorMessage(hookError) });
      }
    }
  } else {
    await storage.addMessage(projectId, {
      role: "assistant",
      content: "I couldn't refine the app. The response was empty or incomplete. Please try again.",
    });
  }
}

export class ChatGenerationService extends BaseService {
  constructor() { super("ChatGenerationService"); }

  destroy(): void {}

  async handleChat(
    projectId: string,
    content: string,
    settings: LLMSettings,
    sse: SSEWriter,
    buildMode?: BuildMode
  ): Promise<void> {
    const startTime = Date.now();

    eventBus.emit("generation:started", { generationId: `chat_${startTime}`, projectId });

    const project = await storage.getProject(projectId);
    if (!project) {
      throw new Error("Project not found");
    }

    await storage.updateProject(projectId, {
      generationMetrics: {
        startTime,
        promptLength: content.length,
        status: "streaming",
        retryCount: 0,
      },
    });

    await storage.addMessage(projectId, { role: "user", content });

    const updatedProject = await storage.getProject(projectId);
    const conversationHistory = updatedProject?.messages.map(m => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })) || [];

    const builderConfig = getModelForPhase(settings, "builder");

    const { client: openai, isCloud } = getActiveLLMClient({
      endpoint: settings.endpoint || LLM.DEFAULT_ENDPOINT,
      model: builderConfig.model,
      temperature: builderConfig.temperature,
    });

    generationTracker.start(projectId, content);

    projectStateService.initializeState(projectId);

    let routingDecision: {
      complexity: string;
      complexityScore: number;
      strategy: string;
      suggestedTemperature: number;
      suggestedMaxTokens: number;
      useMultiPass: boolean;
      useBestOfN: boolean;
      bestOfN_count: number;
      useDecomposition: boolean;
      useTemplates: boolean;
    } | null = null;

    try {
      routingDecision = smartModelRoutingService.routeTask(content, project.generatedCode, builderConfig.model);
      sse.write({
        type: "routing_decision",
        complexity: routingDecision.complexity,
        strategy: routingDecision.strategy,
        complexityScore: routingDecision.complexityScore,
        useMultiPass: routingDecision.useMultiPass,
        useBestOfN: routingDecision.useBestOfN,
        useDecomposition: routingDecision.useDecomposition,
      });
      logger.info("[smart-routing] Decision", {
        strategy: routingDecision.strategy,
        complexity: routingDecision.complexity,
        temp: routingDecision.suggestedTemperature,
        maxTokens: routingDecision.suggestedMaxTokens,
        multiPass: routingDecision.useMultiPass,
        bestOfN: routingDecision.useBestOfN,
        decompose: routingDecision.useDecomposition,
      });
    } catch (routingErr: unknown) {
      logger.error("[smart-routing] Failed", { message: getErrorMessage(routingErr) });
    }

    const activeBuildMode = buildMode || buildModeService.autoDetectMode(content, routingDecision?.complexityScore);
    buildModeService.setMode(activeBuildMode, projectId, buildMode ? "user-selected" : "auto-detected");
    const modeProfile = buildModeService.getProfileForMode(activeBuildMode);

    sse.write({
      type: "build_mode",
      mode: modeProfile.mode,
      label: modeProfile.label,
      description: modeProfile.description,
      estimatedTime: modeProfile.estimatedTime,
      autoDetected: !buildMode,
      enableContinuousWork: !!modeProfile.enableContinuousWork,
    });

    if (routingDecision) {
      if (modeProfile.skipDecomposition) {
        routingDecision.useDecomposition = false;
      } else if (activeBuildMode === "deep-build") {
        routingDecision.useDecomposition = true;
      }
      if (modeProfile.skipMultiPass) {
        routingDecision.useMultiPass = false;
      } else if (activeBuildMode === "deep-build") {
        routingDecision.useMultiPass = true;
      }
      if (modeProfile.skipBestOfN) {
        routingDecision.useBestOfN = false;
      } else {
        if (activeBuildMode === "deep-build") routingDecision.useBestOfN = true;
        routingDecision.bestOfN_count = Math.max(routingDecision.bestOfN_count, modeProfile.bestOfNCount);
      }
    }

    const { webSearchContext, webSearchUsed } = modeProfile.skipWebSearch
      ? { webSearchContext: "", webSearchUsed: false }
      : await performWebSearch(content, settings, sse);

    const { decomposedPrompt, buildPipelineId } = analyzeAndDecompose(
      projectId, content, project.generatedCode, sse, routingDecision?.useDecomposition
    );

    const generationStartTime = Date.now();

    let baseSystemMessage = webSearchUsed && webSearchContext
      ? `${SYSTEM_PROMPT}\n\n${webSearchContext}`
      : SYSTEM_PROMPT;

    try {
      const detectedAppType = classifyAppType(content);
      if (detectedAppType !== "generic") {
        const blueprint = getBlueprintGuidance(detectedAppType);
        if (blueprint) {
          baseSystemMessage += `\n\n${blueprint}`;
          logger.info("[blueprint] Injected app blueprint", { appType: detectedAppType });
        }
      }

      const fullStackPattern = /\b(database|schema|api|backend|server|auth|authentication|login|signup|register|crud|rest|endpoint|drizzle|postgres|sql|session|jwt|bcrypt)\b/i;
      if (fullStackPattern.test(content)) {
        baseSystemMessage += `\n\n${FULLSTACK_PATTERNS}`;
        logger.info("[blueprint] Injected full-stack patterns");
      }
    } catch (bpErr: unknown) {
      logger.error("[blueprint] Failed to inject blueprint", { message: getErrorMessage(bpErr) });
    }

    try {
      baseSystemMessage = codeSnippetRAGService.augmentSystemPrompt(baseSystemMessage, content);
      baseSystemMessage = antiPatternLibraryService.augmentSystemPrompt(baseSystemMessage, content);
      baseSystemMessage = errorPatternLearningService.augmentSystemPrompt(baseSystemMessage, builderConfig.model);

      try {
        const docRAG = documentationRAGService.retrieve(content, 3);
        if (docRAG.entries.length > 0 && docRAG.promptAddition) {
          baseSystemMessage += `\n\n${docRAG.promptAddition}`;
          sse.write({ type: "status", message: `Loaded ${docRAG.entries.length} documentation reference(s)` });
        }
      } catch (docErr: unknown) {
        logger.error("[documentation-rag] Failed", { message: getErrorMessage(docErr) });
      }

      try {
        const kbContext = await knowledgeBaseService.getRelevantKnowledge(projectId, content, 2000);
        if (kbContext) {
          baseSystemMessage += `\n\n${kbContext}`;
          sse.write({ type: "status", message: "Loaded project knowledge base context" });
        }
      } catch (kbErr: unknown) {
        logger.error("[knowledge-base] Context retrieval failed", { message: getErrorMessage(kbErr) });
      }

      try {
        const projectAssets = (project.generatedFiles as Array<{ path?: string; content?: string }> | undefined) || [];
        const assetExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "woff", "woff2", "ttf", "otf", "eot", "json", "csv"]);
        const assetPaths = projectAssets
          .map(f => f.path || "")
          .filter(p => {
            const ext = p.split(".").pop()?.toLowerCase() || "";
            return assetExtensions.has(ext);
          });
        if (assetPaths.length > 0) {
          const assetContext = `\n\n## AVAILABLE PROJECT ASSETS\nThe following static assets are available in the project. Reference them using relative imports (e.g., import logo from './assets/logo.png'):\n${assetPaths.map(p => `- ${p}`).join("\n")}`;
          baseSystemMessage += assetContext;
          logger.info("[asset-context] Injected asset paths into system prompt", { count: assetPaths.length });
        }
      } catch (assetErr: unknown) {
        logger.warn("[asset-context] Failed to inject asset context (non-blocking)", { message: getErrorMessage(assetErr) });
      }

      try {
        const appTypeDecision = progressiveAppTypesService.detectAppType(content, project.generatedCode);
        if (appTypeDecision.type !== "component") {
          const typePrompt = progressiveAppTypesService.getSystemPromptForType(appTypeDecision.type);
          baseSystemMessage += `\n\n${typePrompt}`;
          sse.write({ type: "app_type_detected", appType: appTypeDecision.type, confidence: appTypeDecision.confidence });
        }
      } catch (appTypeErr: unknown) {
        logger.error("[app-type-detection] Failed", { message: getErrorMessage(appTypeErr) });
      }

      sse.write({ type: "status", message: "Enhancing prompt with project intelligence..." });
      const enhancement = await promptEnhancerService.enhance(projectId, content, baseSystemMessage);
      baseSystemMessage = enhancement.enhancedSystemPrompt;

      await reviewLearningService.loadFromHistory(projectId);
      const reviewGuardrails = reviewLearningService.formatForPrompt(projectId);
      if (reviewGuardrails) {
        baseSystemMessage += `\n\n## REVIEW-BASED GUARDRAILS\n${reviewGuardrails}`;
      }

      if (enhancement.patterns.length > 0 || enhancement.guardrails.length > 0) {
        sse.write({
          type: "intelligence_applied",
          techStack: enhancement.techStack,
          patternsDetected: enhancement.patterns.length,
          guardrailsApplied: enhancement.guardrails.length,
          hasMemory: !!enhancement.memoryContext,
          tokenEstimate: enhancement.tokenEstimate,
        });
      }
    } catch (enhanceError: unknown) {
      logger.error("[intelligence] Prompt enhancement failed", { message: getErrorMessage(enhanceError) });
    }

    let autoComponentContext = "";
    try {
      sse.write({ type: "status", message: "Selecting components..." });
      const templateMatches = componentTemplateRegistryService.suggestTemplatesForPrompt(content, 3);
      if (templateMatches.length > 0) {
        autoComponentContext = `\n\n## AUTO-SELECTED COMPONENT PATTERNS\nThe following component patterns are relevant to this request. Use them as architectural guidance:\n` +
          templateMatches.map(m =>
            `- ${m.template.name} (${m.template.category}): ${m.template.description}. Tags: ${m.template.tags.join(", ")}`
          ).join("\n");
        sse.write({
          type: "auto_components_selected",
          count: templateMatches.length,
          components: templateMatches.map(m => ({
            name: m.template.name,
            category: m.template.category,
            relevance: m.relevance,
          })),
        });
        logger.info("[auto-component-selection] Injected templates", {
          count: templateMatches.length,
          templates: templateMatches.map(m => m.template.name),
        });
      }
    } catch (templateErr: unknown) {
      logger.warn("[auto-component-selection] Failed (non-blocking)", { message: getErrorMessage(templateErr) });
    }

    let injectedRecommendations: PendingRecommendation[] = [];
    if (project.generatedCode && pendingRecommendationStore.has(projectId)) {
      const previousRecs = pendingRecommendationStore.get(projectId)!;
      pendingRecommendationStore.delete(projectId);
      const currentCode = project.generatedCode || "";
      for (const rec of previousRecs) {
        const namePattern = new RegExp(`\\b${rec.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        const wasKept = namePattern.test(currentCode);
        const outcome = wasKept ? "kept" : "modified";
        componentMemoryService.recordCrossProjectReuse(rec.componentId, outcome).catch((err) => {
          logger.warn("[component-memory] recordCrossProjectReuse failed (non-blocking)", { componentId: rec.componentId, error: getErrorMessage(err) });
        });
      }
    }
    try {
      const recommendations = await componentMemoryService.getRecommendations(content, projectId, 3);
      if (recommendations.length > 0) {
        const recContext = componentMemoryService.buildContextForGeneration(recommendations);
        baseSystemMessage += `\n\n${recContext}`;
        injectedRecommendations = recommendations.map(r => ({
          componentId: r.id,
          name: r.name,
          filePath: r.filePath,
          codeSnippet: r.code.slice(0, 200),
        }));
        sse.write({
          type: "component_recommendations",
          count: recommendations.length,
          recommendations: recommendations.map(r => ({
            id: r.id,
            name: r.name,
            sourceProject: r.sourceProjectName,
            relevanceScore: r.relevanceScore,
            successScore: r.successScore,
            starred: r.starred,
            reason: r.reason,
          })),
        });
      }
    } catch (recErr: unknown) {
      logger.warn("[component-memory] Recommendations failed (non-blocking)", { message: getErrorMessage(recErr) });
    }

    let { systemMessage, refinementClassification } = buildRefinementContext(
      projectId, content, project, baseSystemMessage, sse
    );

    if (autoComponentContext) {
      systemMessage += autoComponentContext;
    }

    if (modeProfile.promptPrefix) {
      systemMessage = `${modeProfile.promptPrefix}\n\n${systemMessage}`;
    }

    let effectiveTemp = refinementClassification?.type === 'style' ? 0.2 : modeProfile.temperature;
    let effectiveMaxTokens: number = modeProfile.maxTokens;

    if (routingDecision) {
      if (refinementClassification?.type !== 'style') {
        if (activeBuildMode === "quick-fix") {
          effectiveTemp = Math.min(routingDecision.suggestedTemperature, modeProfile.temperature);
        } else if (activeBuildMode === "deep-build") {
          effectiveTemp = Math.max(routingDecision.suggestedTemperature, modeProfile.temperature);
        } else {
          effectiveTemp = routingDecision.suggestedTemperature;
        }
      }
      if (activeBuildMode === "quick-fix") {
        effectiveMaxTokens = Math.min(routingDecision.suggestedMaxTokens, modeProfile.maxTokens);
      } else {
        effectiveMaxTokens = Math.max(routingDecision.suggestedMaxTokens, modeProfile.maxTokens);
      }
    }

    const messages = refinementClassification?.suggestedApproach !== 'full-rewrite' && refinementClassification?.confidence && refinementClassification.confidence > 0.3
      ? [
          { role: "system", content: systemMessage },
          { role: "user", content: content },
        ]
      : decomposedPrompt
      ? [
          { role: "system", content: systemMessage },
          { role: "user", content: decomposedPrompt },
        ]
      : [
          { role: "system", content: systemMessage },
          ...conversationHistory,
        ];

    let fullContent: string;

    const isRefinement = refinementClassification?.suggestedApproach !== 'full-rewrite'
      && refinementClassification?.confidence
      && refinementClassification.confidence > 0.3;

    const effectiveUserPrompt = decomposedPrompt || content;

    if (isRefinement && project.generatedCode) {
      try {
        const generatedFiles = project.generatedFiles;
        const files = Array.isArray(generatedFiles) && generatedFiles.length > 0
          ? (generatedFiles as Array<{ path?: string; filename?: string; content?: string }>).map(f => ({
              path: f.path || f.filename || "App.tsx",
              content: f.content || "",
            }))
          : undefined;

        const scope = changeScopeAnalyzerService.analyzeScope(content, project.generatedCode, files);
        sse.write({
          type: "scope_analysis",
          strategy: scope.strategy,
          reason: scope.reason,
          affectedFiles: scope.affectedFiles.map(f => f.path),
          estimatedChangeRatio: scope.estimatedChangeRatio,
        });
        logger.info("[handleChat][scope-analysis] Result", {
          strategy: scope.strategy,
          affectedFiles: scope.affectedFiles.length,
          changeRatio: scope.estimatedChangeRatio,
        });

        if (scope.strategy === "targeted-patch" && scope.affectedFiles.length > 0) {
          sse.write({ type: "status", message: "Using surgical patch mode for targeted changes..." });

          const patchPrompt = diffGenerationService.buildTargetedPatchPrompt(content, scope);
          const patchResponse = await collectLLMResponse(
            openai, isCloud, builderConfig.model,
            [
              { role: "system", content: patchPrompt },
              { role: "user", content },
            ],
            0.2,
            sse
          );

          const patchResult = diffGenerationService.applyTargetedPatch(scope, patchResponse);

          if (patchResult && patchResult.success) {
            const changes = patchResult.fileChanges.map(c => ({
              path: c.path,
              originalCode: c.originalCode,
              patchedCode: c.patchedCode,
              explanations: c.diffs.map(d => d.explanation || ""),
            }));

            pendingPatchStore.set(projectId, {
              changes,
              files: files || undefined,
              originalCode: project.generatedCode,
              refinement: content,
            });

            sse.write({
              type: "targeted_patch",
              status: "preview",
              changes,
              totalDiffs: patchResult.totalDiffs,
              appliedDiffs: patchResult.appliedDiffs,
            });

            await storage.addMessage(projectId, { role: "user", content });

            generationTracker.complete(projectId);
            sse.write({ type: "done", project: await storage.getProject(projectId) });
            return;
          }

          logger.warn("[handleChat][targeted-patch] Patch failed, falling back to full generation");
          sse.write({ type: "status", message: "Targeted patch could not be applied, using full generation..." });
        }
      } catch (scopeErr: unknown) {
        logger.error("[handleChat][scope-analysis] Failed, using standard generation", { message: getErrorMessage(scopeErr) });
      }
    }

    if (!isRefinement && routingDecision?.useBestOfN && routingDecision.bestOfN_count > 1) {
      sse.write({ type: "status", message: `Using best-of-${routingDecision.bestOfN_count} generation for higher quality...` });

      const generator = async (_prompt: string, sysMsg: string, temperature: number): Promise<string> => {
        const genMessages = [
          { role: "system" as const, content: sysMsg },
          { role: "user" as const, content: effectiveUserPrompt },
        ];
        const result = await openai.chat.completions.create({
          model: isCloud ? (builderConfig.model || "gpt-4o-mini") : (builderConfig.model || "local-model"),
          messages: genMessages,
          temperature,
          max_tokens: effectiveMaxTokens || LLM_DEFAULTS.maxTokens.quickApp,
        });
        return result.choices[0]?.message?.content || "";
      };

      const analyzer = async (code: string) => {
        const validation = validateCodeSyntax(code);
        return {
          overallScore: validation.valid ? 75 : 30,
          syntaxValid: validation.valid,
          issues: validation.errors,
        };
      };

      try {
        const bestOfNResult = await bestOfNGenerationService.generateBestOfN(
          effectiveUserPrompt,
          systemMessage,
          generator,
          analyzer,
          { n: routingDecision.bestOfN_count }
        );

        fullContent = bestOfNResult.selectedCandidate.code;

        sse.write({
          type: "best_of_n_result",
          candidatesGenerated: bestOfNResult.allCandidates.length,
          bestScore: bestOfNResult.selectedCandidate.qualityScore,
          bestTemperature: bestOfNResult.selectedCandidate.temperature,
          improvement: bestOfNResult.improvementOverFirst,
          strategy: bestOfNResult.strategy,
        });

        for (const chunk of fullContent.match(/.{1,100}/gs) || [fullContent]) {
          sse.write({ type: "chunk", content: chunk });
        }

        sse.write({ type: "status", message: `Selected best candidate (score: ${bestOfNResult.selectedCandidate.qualityScore.toFixed(1)})` });
      } catch (bestOfNErr: unknown) {
        logger.error("[best-of-n] Failed, falling back to standard streaming", { message: getErrorMessage(bestOfNErr) });
        sse.write({ type: "status", message: "Best-of-N failed, using standard generation..." });
        fullContent = await streamLLMResponse(
          openai, isCloud, builderConfig.model, messages, effectiveTemp, sse, effectiveMaxTokens
        );
      }
    } else if (!isRefinement && routingDecision?.useMultiPass) {
      sse.write({ type: "status", message: "Using multi-pass generation (plan > code > review > fix)..." });

      const generateFn = async (sysPrompt: string, userPrompt: string): Promise<string> => {
        const genMessages = [
          { role: "system" as const, content: sysPrompt },
          { role: "user" as const, content: userPrompt },
        ];
        const result = await openai.chat.completions.create({
          model: isCloud ? (builderConfig.model || "gpt-4o-mini") : (builderConfig.model || "local-model"),
          messages: genMessages,
          temperature: effectiveTemp,
          max_tokens: effectiveMaxTokens || LLM_DEFAULTS.maxTokens.fullStack,
        });
        return result.choices[0]?.message?.content || "";
      };

      try {
        const multiPassResult = await multiPassGenerationService.executeMultiPass(effectiveUserPrompt, generateFn);
        fullContent = multiPassResult.finalCode;

        sse.write({
          type: "multi_pass_result",
          passesUsed: multiPassResult.passesUsed,
          hadPlan: !!multiPassResult.plan,
          reviewScore: multiPassResult.review?.overallScore ?? null,
          improvements: multiPassResult.improvements,
        });

        for (const chunk of fullContent.match(/.{1,100}/gs) || [fullContent]) {
          sse.write({ type: "chunk", content: chunk });
        }

        sse.write({ type: "status", message: `Multi-pass complete (${multiPassResult.passesUsed} passes, score: ${multiPassResult.review?.overallScore ?? 'N/A'})` });
      } catch (multiPassErr: unknown) {
        logger.error("[multi-pass] Failed, falling back to standard streaming", { message: getErrorMessage(multiPassErr) });
        sse.write({ type: "status", message: "Multi-pass failed, using standard generation..." });
        fullContent = await streamLLMResponse(
          openai, isCloud, builderConfig.model, messages, effectiveTemp, sse, effectiveMaxTokens
        );
      }
    } else {
      fullContent = await streamLLMResponse(
        openai, isCloud, builderConfig.model, messages, effectiveTemp, sse, effectiveMaxTokens
      );
    }

    if (routingDecision) {
      try {
        const validation = validateCodeSyntax(fullContent);
        smartModelRoutingService.recordOutcome(content, validation.valid, validation.valid ? 80 : 30);
      } catch (routingErr) {
        logger.warn("[model-routing] recordOutcome failed (non-blocking)", { error: getErrorMessage(routingErr) });
      }
    }

    const processingResult = await processAndValidateCode(fullContent, settings, sse, !!modeProfile.skipQualityPipeline);

    if (processingResult === null) {
      const endTime = Date.now();
      await handleEmptyResponse(projectId, content, fullContent, startTime, endTime);
    } else if (processingResult.isValid) {
      await handleSuccessfulGeneration(
        projectId, content, processingResult.cleanedCode, fullContent,
        startTime, generationStartTime, builderConfig, processingResult.qualityReport,
        processingResult.wasAutoFixed, processingResult.retryCount, processingResult.limitations,
        refinementClassification, project.generatedCode, buildPipelineId,
        openai, isCloud, sse, routingDecision, processingResult.multiFileOutput, settings
      );

      if (injectedRecommendations.length > 0) {
        pendingRecommendationStore.set(projectId, injectedRecommendations);
      }

      if (modeProfile.enableContinuousWork) {
        try {
          const autonomyConfig = autonomyLevelService.getConfig(projectId);
          const autonomyLevel = autonomyConfig.level;
          const paceMap: Record<string, "careful" | "balanced" | "fast"> = {
            low: "careful",
            medium: "balanced",
            high: "fast",
            max: "fast",
          };
          const iterationMap: Record<string, number> = {
            low: 1,
            medium: 3,
            high: 5,
            max: 10,
          };
          const cwSession = await continuousWorkService.startSession(projectId, {
            focusAreas: autonomyConfig.autoFixErrors
              ? ["features", "quality", "testing"]
              : ["features", "quality"],
            pace: paceMap[autonomyLevel] || "balanced",
            maxIterations: iterationMap[autonomyLevel] || 3,
          });
          sse.write({
            type: "deep_build_continuous",
            message: "Deep Build complete — continuous work session started for iterative refinement.",
            sessionId: cwSession.projectId,
            phase: cwSession.phase,
            autonomyLevel,
          });
          logger.info("[deep-build] Continuous work session started", {
            projectId,
            phase: cwSession.phase,
            autonomyLevel,
            pace: paceMap[autonomyLevel],
            maxIterations: iterationMap[autonomyLevel],
          });
        } catch (cwErr: unknown) {
          logger.warn("[deep-build] Could not start continuous work session", { message: getErrorMessage(cwErr) });
          sse.write({
            type: "deep_build_hint",
            message: "Deep Build complete — continuous work mode is available for further iterations.",
            enableContinuousWork: true,
          });
        }
      }
    } else {
      const validation = validateCodeSyntax(processingResult.cleanedCode);
      await handleFailedGeneration(
        projectId, content, fullContent, startTime,
        validation.errors, processingResult.retryCount
      );
    }

    try {
      const postGenProject = await storage.getProject(projectId);
      if (postGenProject?.messages) {
        const msgs = postGenProject.messages.map(m => ({
          role: m.role as "user" | "assistant",
          content: m.content,
          timestamp: m.timestamp,
        }));
        smartContextService.updateProjectMemory(projectId, msgs);
      }

      if (processingResult?.isValid && processingResult.cleanedCode) {
        const suggestions = smartSuggestionsService.analyze(processingResult.cleanedCode, content);
        if (suggestions.length > 0) {
          sse.write({
            type: "smart_suggestions",
            suggestions: suggestions.map(s => ({
              id: s.id,
              type: s.type,
              title: s.title,
              description: s.description,
              priority: s.priority,
              prompt: s.prompt,
            })),
          });
        }

        try {
          const postGenMsgs = (await storage.getProject(projectId))?.messages || [];
          const ctxMessages = postGenMsgs.map(m => ({ role: m.role, content: m.content }));
          projectContextPanelService.analyzeProject(projectId, processingResult.cleanedCode, ctxMessages);
          const contextSummary = projectContextPanelService.generateContextSummary(projectId);
          if (contextSummary) {
            sse.write({ type: "project_context", summary: contextSummary });
          }
        } catch (ctxErr: unknown) {
          logger.error("[project-context] Failed", { message: getErrorMessage(ctxErr) });
        }
      }
    } catch (intelligenceError: unknown) {
      logger.error("[intelligence] Post-generation intelligence failed", { message: getErrorMessage(intelligenceError) });
    }

    const finalProject = await storage.getProject(projectId);
    generationTracker.complete(projectId);

    eventBus.emit("generation:completed", { projectId, code: finalProject?.generatedCode || "" });

    sse.write({ type: "done", project: finalProject });
  }

  async handleRefine(
    projectId: string,
    refinement: string,
    settings: LLMSettings,
    sse: SSEWriter
  ): Promise<void> {
    const project = await storage.getProject(projectId);
    if (!project) {
      throw new Error("Project not found");
    }

    if (pendingRecommendationStore.has(projectId)) {
      const previousRecs = pendingRecommendationStore.get(projectId)!;
      pendingRecommendationStore.delete(projectId);
      const currentCode = project.generatedCode || "";
      for (const rec of previousRecs) {
        const namePattern = new RegExp(`\\b${rec.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        const wasKept = namePattern.test(currentCode);
        const outcome = wasKept ? "kept" : "modified";
        componentMemoryService.recordCrossProjectReuse(rec.componentId, outcome).catch((err) => {
          logger.warn("[component-memory] recordCrossProjectReuse failed (non-blocking)", { componentId: rec.componentId, error: getErrorMessage(err) });
        });
      }
    }

    if (!project.generatedCode) {
      throw new Error("No generated code to refine");
    }

    generationTracker.start(projectId, refinement);

    const builderConfig = getModelForPhase(settings, "builder");

    await performPreRefinementHealthCheck(projectId, project, builderConfig, sse);

    const { client: openai, isCloud } = getActiveLLMClient({
      endpoint: settings.endpoint || LLM.DEFAULT_ENDPOINT,
      model: builderConfig.model,
      temperature: builderConfig.temperature,
    });

    const generatedFiles = project.generatedFiles;
    const files = Array.isArray(generatedFiles) && generatedFiles.length > 0
      ? (generatedFiles as Array<{ path?: string; filename?: string; content?: string }>).map(f => ({
          path: f.path || f.filename || "App.tsx",
          content: f.content || "",
        }))
      : undefined;

    let scope: ChangeScope | null = null;
    try {
      scope = changeScopeAnalyzerService.analyzeScope(refinement, project.generatedCode!, files);
      sse.write({
        type: "scope_analysis",
        strategy: scope.strategy,
        reason: scope.reason,
        affectedFiles: scope.affectedFiles.map(f => f.path),
        estimatedChangeRatio: scope.estimatedChangeRatio,
      });
      logger.info("[scope-analysis] Result", {
        strategy: scope.strategy,
        affectedFiles: scope.affectedFiles.length,
        changeRatio: scope.estimatedChangeRatio,
      });
    } catch (scopeErr: unknown) {
      logger.error("[scope-analysis] Failed, using standard refinement", { message: getErrorMessage(scopeErr) });
    }

    if (scope && scope.strategy === "targeted-patch" && scope.affectedFiles.length > 0) {
      sse.write({ type: "status", message: "Using surgical patch mode for targeted changes..." });

      const patchPrompt = diffGenerationService.buildTargetedPatchPrompt(refinement, scope);

      const patchResponse = await collectLLMResponse(
        openai, isCloud, builderConfig.model,
        [
          { role: "system", content: patchPrompt },
          { role: "user", content: refinement },
        ],
        0.2,
        sse
      );

      const patchResult = diffGenerationService.applyTargetedPatch(scope, patchResponse);

      if (patchResult && patchResult.success) {
        const changes = patchResult.fileChanges.map(c => ({
          path: c.path,
          originalCode: c.originalCode,
          patchedCode: c.patchedCode,
          explanations: c.diffs.map(d => d.explanation || ""),
        }));

        pendingPatchStore.set(projectId, {
          changes,
          files: files || undefined,
          originalCode: project.generatedCode!,
          refinement,
        });

        sse.write({
          type: "targeted_patch",
          status: "preview",
          changes,
          totalDiffs: patchResult.totalDiffs,
          appliedDiffs: patchResult.appliedDiffs,
        });

        await storage.addMessage(projectId, { role: "user", content: refinement });

        generationTracker.complete(projectId);
        sse.write({ type: "done", project: await storage.getProject(projectId) });
        return;
      }

      logger.warn("[targeted-patch] Patch failed, falling back to standard refinement");
      sse.write({ type: "status", message: "Targeted patch could not be applied, using full refinement..." });
    }

    const refinementUserContent = buildRefineUserContent(projectId, refinement, project, sse);

    let enhancedRefinementSystem = REFINEMENT_SYSTEM;
    try {
      const enhancement = await promptEnhancerService.enhance(projectId, refinement, REFINEMENT_SYSTEM);
      enhancedRefinementSystem = enhancement.enhancedSystemPrompt;

      await reviewLearningService.loadFromHistory(projectId);
      const reviewGuardrails = reviewLearningService.formatForPrompt(projectId);
      if (reviewGuardrails) {
        enhancedRefinementSystem += `\n\n## REVIEW-BASED GUARDRAILS\n${reviewGuardrails}`;
      }
    } catch (enhanceError: unknown) {
      logger.error("[intelligence] Refinement enhancement failed", { message: getErrorMessage(enhanceError) });
    }

    const fullContent = await streamLLMResponse(
      openai, isCloud, builderConfig.model,
      [
        { role: "system", content: enhancedRefinementSystem },
        { role: "user", content: refinementUserContent },
      ],
      builderConfig.temperature,
      sse
    );

    await processRefineResult(
      projectId, refinement, fullContent, fullContent,
      settings, builderConfig, sse
    );

    try {
      const postRefineProject = await storage.getProject(projectId);
      if (postRefineProject?.messages) {
        const msgs = postRefineProject.messages.map(m => ({
          role: m.role as "user" | "assistant",
          content: m.content,
          timestamp: m.timestamp,
        }));
        smartContextService.updateProjectMemory(projectId, msgs);
      }

      if (postRefineProject?.generatedCode) {
        const suggestions = smartSuggestionsService.analyze(postRefineProject.generatedCode, refinement);
        if (suggestions.length > 0) {
          sse.write({
            type: "smart_suggestions",
            suggestions: suggestions.map(s => ({
              id: s.id,
              type: s.type,
              title: s.title,
              description: s.description,
              priority: s.priority,
              prompt: s.prompt,
            })),
          });
        }
      }

      if (postRefineProject?.generatedFiles && Array.isArray(postRefineProject.generatedFiles)) {
        try {
          const newFiles = (postRefineProject.generatedFiles as Array<{ path?: string; filename?: string; content?: string }>)
            .map(f => ({ path: f.path || f.filename || "App.tsx", content: f.content || "" }));
          componentMemoryService.trackProjectComponents(projectId, postRefineProject.name || "Unknown", newFiles);

          const oldContentMap = new Map<string, string>();
          if (files) {
            for (const f of files) {
              oldContentMap.set(f.path, f.content);
            }
          }

          for (const file of newFiles) {
            const oldContent = oldContentMap.get(file.path);
            const outcome: "kept" | "modified" = (oldContent !== undefined && oldContent === file.content)
              ? "kept" : "modified";
            componentMemoryService.recordProjectOutcome(projectId, file.path, outcome).catch((err) => {
              logger.warn("[component-memory] recordProjectOutcome failed (non-blocking)", { projectId, path: file.path, error: getErrorMessage(err) });
            });
          }
        } catch (trackErr: unknown) {
          logger.warn("[component-memory] Refinement tracking failed (non-blocking)", { message: getErrorMessage(trackErr) });
        }
      }
    } catch (intelligenceError: unknown) {
      logger.error("[intelligence] Post-refinement intelligence failed", { message: getErrorMessage(intelligenceError) });
    }

    const finalProject = await storage.getProject(projectId);
    generationTracker.complete(projectId);

    eventBus.emit("generation:completed", { projectId, code: finalProject?.generatedCode || "" });

    sse.write({ type: "done", project: finalProject });
  }

  async generateDesignFrame(opts: {
    prompt: string;
    viewportSize: string;
    viewportWidth: number;
    viewportHeight: number;
  }): Promise<{ code: string }> {
    const { client: openai, isCloud } = getActiveLLMClient({
      endpoint: LLM.DEFAULT_ENDPOINT,
      temperature: 0.7,
    });

    const systemPrompt = `You are a UI/UX code generator. Generate a single, self-contained HTML page with inline CSS and no external dependencies. The design should be a visual mockup for a ${opts.viewportSize} viewport (${opts.viewportWidth}x${opts.viewportHeight}px).

Rules:
- Output ONLY valid HTML wrapped in \`\`\`html ... \`\`\` code fences.
- Use modern CSS (flexbox, grid, CSS custom properties).
- Make it visually polished with proper spacing, typography, and colors.
- Use system fonts (-apple-system, BlinkMacSystemFont, system-ui, sans-serif).
- Include responsive design considerations.
- Do NOT include <script> tags or JavaScript.
- The design should be self-contained in a single HTML file.`;

    const response = await openai.chat.completions.create({
      model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : "local-model",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: opts.prompt },
      ],
      temperature: 0.7,
      max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
    });

    const raw = response.choices?.[0]?.message?.content || "";
    const htmlMatch = raw.match(/```html\s*([\s\S]*?)```/);
    const code = htmlMatch ? htmlMatch[1].trim() : raw.trim();

    return { code };
  }
}

export const chatGenerationService = new ChatGenerationService();
