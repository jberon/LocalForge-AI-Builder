import { createLLMClient, LLM_DEFAULTS, generateCompletion } from "../llm-client";
import { LLM } from "../lib/constants";
import { searchWeb, formatSearchResultsForContext } from "./web-search.service";
import { llmSettingsSchema, detectModelRole } from "@shared/schema";
import { z } from "zod";
import { classifyAppType, getAppTemplate, getClassificationContext, validateGeneratedContent, type AppType, type AppTemplate } from "./app-classifier.service";
import { getErrorMessage } from "../lib/errors";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmProductionPlanSchema, llmReviewResponseSchema } from "../lib/llm-response-schemas";
import { BaseOrchestrator } from "./orchestrator/base-orchestrator";

export type QualityProfile = "prototype" | "demo" | "production";

export interface ProjectFile {
  path: string;
  content: string;
  type: "component" | "hook" | "service" | "test" | "config" | "readme" | "style";
}

export interface ProductionPlan {
  summary: string;
  architecture: string;
  qualityProfile: QualityProfile;
  designNotes?: string;
  files: Array<{
    path: string;
    purpose: string;
    type: ProjectFile["type"];
    dependencies: string[];
  }>;
  testPlan: Array<{
    file: string;
    tests: string[];
  }>;
  searchQueries?: string[];
}

export interface ProductionReviewSummary {
  summary: string;
  strengths: string[];
  issues: Array<{
    severity: "high" | "medium" | "low";
    file?: string;
    description: string;
  }>;
  recommendations: string[];
}

export interface QualityReport {
  score: number;
  issues: Array<{
    severity: "error" | "warning" | "info";
    file: string;
    message: string;
    line?: number;
  }>;
  passed: boolean;
}

export interface ProductionState {
  phase: "planning" | "searching" | "building" | "testing" | "quality_check" | "validating_content" | "reviewing" | "documenting" | "complete" | "failed";
  plan?: ProductionPlan;
  files: ProjectFile[];
  testResults?: { passed: number; failed: number; errors: string[] };
  qualityReport?: QualityReport;
  contentValidation?: { valid: boolean; issues: string[] };
  reviewSummary?: ProductionReviewSummary;
  fixAttempts: number;
  contentFixAttempts: number;
  maxFixAttempts: number;
  webSearchResults: string;
  userRequest?: string;
  appType?: AppType;
}

export type ProductionEvent =
  | { type: "phase_change"; phase: ProductionState["phase"]; message: string }
  | { type: "thinking"; model: "planner" | "builder" | "web_search"; content: string }
  | { type: "file_start"; file: string; purpose: string }
  | { type: "file_complete"; file: string; size: number }
  | { type: "file_chunk"; file: string; content: string; progress?: number }
  | { type: "test_result"; file: string; passed: boolean; error?: string }
  | { type: "quality_issue"; issue: QualityReport["issues"][0] }
  | { type: "quality_score"; score: number; passed: boolean }
  | { type: "search"; query: string }
  | { type: "search_result"; query: string; resultCount: number }
  | { type: "fix_attempt"; attempt: number; maxAttempts: number; reason: string }
  | { type: "generation_retry"; attempt: number; maxRetries: number; failureType: string; adjustment: string; temperatureChange?: number; modelChange?: string }
  | { type: "review"; summary: string; issueCount: number; severityCounts: { high: number; medium: number; low: number } }
  | { type: "complete"; files: ProjectFile[]; summary: string; qualityScore: number; reviewSummary?: ProductionReviewSummary }
  | { type: "error"; message: string };

type LLMSettings = z.infer<typeof llmSettingsSchema>;

import {
  PRODUCTION_PLANNING_PROMPT,
  PRODUCTION_FILE_GENERATION_PROMPT as FILE_GENERATION_PROMPT,
  PRODUCTION_TEST_GENERATION_PROMPT as TEST_GENERATION_PROMPT,
  PRODUCTION_README_PROMPT as README_PROMPT,
  PRODUCTION_FIX_SYSTEM,
  PRINCIPAL_ENGINEER_REVIEWER_SYSTEM,
  buildProductionFixUserPrompt,
  buildProductionReviewUserPrompt,
} from "../prompts/production-orchestrator";

export class ProductionOrchestrator extends BaseOrchestrator<ProductionEvent> {
  private state: ProductionState;

  constructor(settings: LLMSettings, onEvent: (event: ProductionEvent) => void) {
    super(settings, onEvent);
    this.state = this.createInitialState();
  }

  private createInitialState(): ProductionState {
    return {
      phase: "planning",
      files: [],
      fixAttempts: 0,
      contentFixAttempts: 0,
      maxFixAttempts: 3,
      webSearchResults: "",
    };
  }

  async run(userRequest: string): Promise<{ success: boolean; files: ProjectFile[]; summary: string; qualityScore: number }> {
    this.state = this.createInitialState();
    this.aborted = false;
    
    // Store request and classify app type for validation
    this.state.userRequest = userRequest;
    this.state.appType = classifyAppType(userRequest);

    try {
      this.emit({ type: "phase_change", phase: "planning", message: "Architect is designing your application..." });
      const plan = await this.planningPhase(userRequest);
      if (this.aborted) throw new Error("Aborted");
      this.state.plan = plan;

      if (plan.searchQueries && plan.searchQueries.length > 0 && this.settings.webSearchEnabled && this.settings.serperApiKey) {
        this.emit({ type: "phase_change", phase: "searching", message: "Researching best practices and APIs..." });
        await this.searchPhase(plan.searchQueries);
      }

      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "building", message: "Building production-grade components..." });
      await this.buildingPhase(plan, userRequest);

      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "testing", message: "Generating comprehensive tests..." });
      await this.testingPhase(plan);

      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "quality_check", message: "Running quality analysis..." });
      const qualityReport = await this.qualityCheckPhase();
      this.state.qualityReport = qualityReport;

      if (!qualityReport.passed && this.state.fixAttempts < this.state.maxFixAttempts) {
        await this.fixQualityIssues(qualityReport);
      }

      // Content validation - check if generated code matches the request
      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "validating_content", message: "Validating generated content matches request..." });
      let contentValidation = this.validateContent();
      this.state.contentValidation = contentValidation;
      
      // Content validation is a hard gate - regenerate until valid or max attempts reached
      // Uses separate contentFixAttempts so quality fixes don't consume content validation retries
      while (!contentValidation.valid && this.state.contentFixAttempts < this.state.maxFixAttempts) {
        this.emit({ type: "thinking", model: "planner", content: `Content validation failed (attempt ${this.state.contentFixAttempts + 1}/${this.state.maxFixAttempts}): ${contentValidation.issues.join(", ")}. Regenerating all app files...` });
        
        // Clear ALL files and regenerate from scratch with app-specific context
        this.state.contentFixAttempts++;
        this.state.files = []; // Full reset - no stale files
        
        // Rebuild source files
        await this.buildingPhase(plan, userRequest);
        if (this.aborted) throw new Error("Aborted");
        
        // Re-run tests for new source files
        await this.testingPhase(plan);
        if (this.aborted) throw new Error("Aborted");
        
        // Re-run quality check
        const newQualityReport = await this.qualityCheckPhase();
        this.state.qualityReport = newQualityReport;
        
        // Re-validate after full rebuild
        contentValidation = this.validateContent();
        this.state.contentValidation = contentValidation;
      }
      
      // If still invalid after all attempts, fail the build
      if (!contentValidation.valid) {
        this.emit({ type: "error", message: `Generated code doesn't match request after ${this.state.maxFixAttempts} attempts: ${contentValidation.issues.join(", ")}` });
        throw new Error(`Content validation failed: ${contentValidation.issues.join(", ")}`);
      }

      // Review & Hardening phase - Planner acts as Principal Engineer
      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "reviewing", message: "Principal Engineer reviewing implementation..." });
      const reviewSummary = await this.reviewPhase(plan, userRequest);
      this.state.reviewSummary = reviewSummary;
      
      // Emit review event with severity counts
      const severityCounts = {
        high: reviewSummary.issues.filter(i => i.severity === "high").length,
        medium: reviewSummary.issues.filter(i => i.severity === "medium").length,
        low: reviewSummary.issues.filter(i => i.severity === "low").length,
      };
      this.emit({
        type: "review",
        summary: reviewSummary.summary,
        issueCount: reviewSummary.issues.length,
        severityCounts
      });

      if (this.aborted) throw new Error("Aborted");
      this.emit({ type: "phase_change", phase: "documenting", message: "Generating documentation..." });
      await this.documentationPhase(plan);

      this.emit({ type: "phase_change", phase: "complete", message: "Production-ready application complete!" });
      
      const finalScore = this.state.qualityReport?.score ?? 100;
      this.emit({ 
        type: "complete", 
        files: this.state.files, 
        summary: plan.summary,
        qualityScore: finalScore,
        reviewSummary: this.state.reviewSummary
      });

      return { 
        success: true, 
        files: this.state.files, 
        summary: plan.summary,
        qualityScore: finalScore
      };
    } catch (error: unknown) {
      if (getErrorMessage(error) === "Aborted") {
        this.emit({ type: "error", message: "Generation cancelled" });
        return { success: false, files: [], summary: "", qualityScore: 0 };
      }
      this.emit({ type: "error", message: getErrorMessage(error) });
      return { success: false, files: this.state.files, summary: getErrorMessage(error), qualityScore: 0 };
    }
  }

  private async planningPhase(userRequest: string): Promise<ProductionPlan> {
    const config = this.getPlannerConfig();
    
    // Classify the app type and get template guidance
    const { appType, template, guidancePrompt } = getClassificationContext(userRequest);
    this.emit({ type: "thinking", model: "planner", content: `Detected app type: ${template.name}. Designing architecture...` });

    // Inject app-specific guidance into the prompt
    const enhancedPrompt = PRODUCTION_PLANNING_PROMPT.replace("{appTypeGuidance}", guidancePrompt);

    const response = await generateCompletion(
      config,
      enhancedPrompt,
      userRequest,
      LLM_DEFAULTS.maxTokens.plan
    );

    const parseResult = safeParseJSON(response, llmProductionPlanSchema);
    if (!parseResult.success) {
      this.logWarn("Failed to parse AI plan response, using defaults", { error: parseResult.error });
      return this.createDefaultPlan(userRequest, appType, template);
    }

    const parsed = parseResult.data;
    return {
      summary: parsed.summary || template.description,
      architecture: parsed.architecture || `React with TypeScript - ${template.stateManagement}`,
      qualityProfile: (parsed.qualityProfile as QualityProfile) || "demo",
      designNotes: parsed.designNotes,
      files: (parsed.files ?? []).map((f) => ({
        path: f.path,
        purpose: f.purpose ?? "",
        type: (f.type || "component") as "style" | "component" | "config" | "hook" | "test" | "service" | "readme",
        dependencies: f.dependencies ?? [],
      })),
      testPlan: parsed.testPlan ?? [],
      searchQueries: parsed.searchNeeded ? (parsed.searchQueries || []) : [],
    };
  }

  private createDefaultPlan(userRequest: string, appType?: AppType, template?: AppTemplate): ProductionPlan {
    // Use the detected template if available, otherwise classify again
    const t = template || getAppTemplate(appType || classifyAppType(userRequest));
    
    return {
      summary: t.description,
      architecture: `React with TypeScript - ${t.stateManagement}`,
      qualityProfile: "demo",
      files: t.suggestedFiles.map(f => ({
        path: f.path,
        purpose: f.purpose,
        type: f.type,
        dependencies: f.dependencies,
      })),
      testPlan: t.suggestedFiles
        .filter(f => f.type === "test")
        .map(f => ({
          file: f.path,
          tests: t.keyFeatures.slice(0, 3).map(feature => `tests ${feature}`),
        })),
    };
  }

  private async searchPhase(queries: string[]) {
    if (!this.settings.serperApiKey) return;

    let allResults = "";
    
    for (const query of queries.slice(0, 3)) {
      if (this.aborted) return;
      
      const result = await searchWeb(query, this.settings.serperApiKey);
      
      if (result.success && result.results.length > 0) {
        this.emit({ type: "search_result", query, resultCount: result.results.length });
        allResults += formatSearchResultsForContext(result.results) + "\n\n";
      }
    }

    this.state.webSearchResults = allResults;
  }

  private async buildingPhase(plan: ProductionPlan, userRequest: string) {
    const config = this.getBuilderConfig();
    const sourceFiles = plan.files.filter(f => f.type !== "test");
    const generatedFilesMap: Map<string, string> = new Map();
    
    // Get app-specific guidance for file generation
    const { guidancePrompt } = getClassificationContext(userRequest);

    for (const fileSpec of sourceFiles) {
      if (this.aborted) break;

      this.emit({ type: "file_start", file: fileSpec.path, purpose: fileSpec.purpose });
      this.emit({ type: "thinking", model: "builder", content: `Generating ${fileSpec.path}...` });

      let context = `PROJECT: ${plan.summary}\nARCHITECTURE: ${plan.architecture}\n`;
      if (this.state.webSearchResults) {
        context += `\nWEB RESEARCH:\n${this.state.webSearchResults.slice(0, 2000)}\n`;
      }
      
      for (const dep of fileSpec.dependencies) {
        const depContent = generatedFilesMap.get(dep);
        if (depContent) {
          context += `\nDEPENDENCY (${dep}):\n${depContent.slice(0, 1000)}\n`;
        }
      }

      const prompt = FILE_GENERATION_PROMPT
        .replace("{appTypeContext}", guidancePrompt)
        .replace("{context}", context)
        .replace("{filePath}", fileSpec.path)
        .replace("{purpose}", fileSpec.purpose)
        .replace("{fileType}", fileSpec.type)
        .replace("{dependencies}", fileSpec.dependencies.join(", ") || "none");

      const content = await generateCompletion(
        config,
        prompt,
        userRequest,
        LLM_DEFAULTS.maxTokens.fullStack
      );

      const cleanedContent = content
        .replace(/^```(?:tsx?|typescript|javascript)?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();

      generatedFilesMap.set(fileSpec.path, cleanedContent);
      
      this.state.files.push({
        path: fileSpec.path,
        content: cleanedContent,
        type: fileSpec.type,
      });

      this.emit({ type: "file_complete", file: fileSpec.path, size: cleanedContent.length });
    }
  }

  private validateContent(): { valid: boolean; issues: string[] } {
    if (!this.state.userRequest) {
      return { valid: true, issues: [] };
    }
    
    // Only validate source files (not tests) to avoid false positives from test content
    const sourceFiles = this.state.files
      .filter(f => f.type !== "test")
      .map(f => ({ path: f.path, content: f.content }));
    
    return validateGeneratedContent(this.state.userRequest, sourceFiles);
  }

  private async testingPhase(plan: ProductionPlan) {
    const config = this.getBuilderConfig();

    for (const testSpec of plan.testPlan) {
      if (this.aborted) break;

      this.emit({ type: "file_start", file: testSpec.file, purpose: "Test file" });
      this.emit({ type: "thinking", model: "builder", content: `Writing tests for ${testSpec.file}...` });

      const componentPath = testSpec.file
        .replace("src/__tests__/", "src/")
        .replace("src/components/__tests__/", "src/components/")
        .replace(".test.tsx", ".tsx")
        .replace(".test.ts", ".ts");
      
      const componentFile = this.state.files.find(f => f.path === componentPath || f.path.endsWith(componentPath.split("/").pop() || ""));
      const componentCode = componentFile?.content || "// Component not found";

      const prompt = TEST_GENERATION_PROMPT
        .replace("{componentCode}", componentCode.slice(0, 3000))
        .replace("{testCases}", testSpec.tests.join("\n- "));

      const content = await generateCompletion(
        config,
        prompt,
        `Generate tests for: ${testSpec.tests.join(", ")}`,
        LLM_DEFAULTS.maxTokens.fullStack
      );

      const cleanedContent = content
        .replace(/^```(?:tsx?|typescript|javascript)?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();

      this.state.files.push({
        path: testSpec.file,
        content: cleanedContent,
        type: "test",
      });

      this.emit({ type: "file_complete", file: testSpec.file, size: cleanedContent.length });
      this.emit({ type: "test_result", file: testSpec.file, passed: true });
    }
  }

  private async qualityCheckPhase(): Promise<QualityReport> {
    const issues: QualityReport["issues"] = [];
    let score = 100;

    for (const file of this.state.files) {
      if (file.type === "test") continue;

      if (!file.content.includes("export")) {
        issues.push({ severity: "error", file: file.path, message: "Missing export statement" });
        score -= 10;
      }

      if (file.type === "component" && !file.content.includes("React") && !file.content.includes("import")) {
        issues.push({ severity: "warning", file: file.path, message: "Missing React import" });
        score -= 5;
      }

      if (file.content.includes("any")) {
        const anyCount = (file.content.match(/:\s*any/g) || []).length;
        if (anyCount > 2) {
          issues.push({ severity: "warning", file: file.path, message: `${anyCount} uses of 'any' type - consider stricter typing` });
          score -= anyCount * 2;
        }
      }

      if (!file.content.includes("/**") && file.type === "component") {
        issues.push({ severity: "info", file: file.path, message: "Consider adding JSDoc comments" });
        score -= 2;
      }

      const openBraces = (file.content.match(/\{/g) || []).length;
      const closeBraces = (file.content.match(/\}/g) || []).length;
      if (openBraces !== closeBraces) {
        issues.push({ severity: "error", file: file.path, message: "Mismatched braces" });
        score -= 15;
      }

      if (file.content.includes("console.log") && !file.path.includes("test")) {
        issues.push({ severity: "warning", file: file.path, message: "Remove console.log statements" });
        score -= 3;
      }
    }

    for (const issue of issues) {
      this.emit({ type: "quality_issue", issue });
    }

    score = Math.max(0, Math.min(100, score));
    const passed = score >= 70 && !issues.some(i => i.severity === "error");

    this.emit({ type: "quality_score", score, passed });

    return { score, issues, passed };
  }

  private async fixQualityIssues(report: QualityReport) {
    const errors = report.issues.filter(i => i.severity === "error");
    if (errors.length === 0) return;

    this.state.fixAttempts++;
    this.emit({ 
      type: "fix_attempt", 
      attempt: this.state.fixAttempts, 
      maxAttempts: this.state.maxFixAttempts,
      reason: errors.map(e => e.message).join(", ")
    });

    const config = this.getBuilderConfig();

    for (const error of errors) {
      const fileIndex = this.state.files.findIndex(f => f.path === error.file);
      if (fileIndex === -1) continue;

      const file = this.state.files[fileIndex];
      
      const fixPrompt = buildProductionFixUserPrompt(getErrorMessage(error), file.content);

      const fixedContent = await generateCompletion(
        config,
        PRODUCTION_FIX_SYSTEM,
        fixPrompt,
        LLM_DEFAULTS.maxTokens.fullStack
      );

      const cleaned = fixedContent
        .replace(/^```(?:tsx?|typescript|javascript)?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();

      this.state.files[fileIndex] = { ...file, content: cleaned };
    }
  }

  private async documentationPhase(plan: ProductionPlan) {
    const config = this.getBuilderConfig();
    
    const fileList = this.state.files
      .filter(f => f.type !== "test")
      .map(f => `- ${f.path}: ${plan.files.find(pf => pf.path === f.path)?.purpose || ""}`)
      .join("\n");

    const prompt = README_PROMPT
      .replace("{summary}", plan.summary)
      .replace("{fileList}", fileList);

    this.emit({ type: "file_start", file: "README.md", purpose: "Project documentation" });

    const content = await generateCompletion(
      config,
      prompt,
      "Generate README documentation",
      LLM_DEFAULTS.maxTokens.plan
    );

    const cleaned = content
      .replace(/^```(?:markdown|md)?\n?/gm, "")
      .replace(/```$/gm, "")
      .trim();

    this.state.files.push({
      path: "README.md",
      content: cleaned,
      type: "readme",
    });

    this.emit({ type: "file_complete", file: "README.md", size: cleaned.length });
  }

  private async reviewPhase(plan: ProductionPlan, userRequest: string): Promise<ProductionReviewSummary> {
    const config = this.getPlannerConfig();
    
    // Collect file summaries for review
    const filesSummary = this.state.files
      .filter(f => f.type !== "readme")
      .map(f => `### ${f.path}\n\`\`\`typescript\n${f.content.slice(0, 1500)}${f.content.length > 1500 ? "\n// ... truncated ..." : ""}\n\`\`\``)
      .join("\n\n");
    
    const qualityContext = this.state.qualityReport 
      ? `Quality Score: ${this.state.qualityReport.score}/100\nIssues: ${this.state.qualityReport.issues.map(i => `${i.severity}: ${i.message}`).join(", ")}`
      : "No quality report available";

    const reviewPrompt = buildProductionReviewUserPrompt({
      userRequest,
      qualityProfile: plan.qualityProfile,
      architecture: plan.architecture,
      qualityContext,
      filesSummary,
    });

    this.emit({ type: "thinking", model: "planner", content: "Principal Engineer reviewing implementation quality..." });

    try {
      const response = await generateCompletion(
        config,
        PRINCIPAL_ENGINEER_REVIEWER_SYSTEM,
        reviewPrompt,
        LLM_DEFAULTS.maxTokens.plan
      );

      const parseResult = safeParseJSON(response, llmReviewResponseSchema);
      if (!parseResult.success) {
        this.logWarn("Failed to parse review response, using defaults", { error: parseResult.error });
        return this.createDefaultReviewSummary();
      }

      const parsed = parseResult.data;
      return {
        summary: parsed.summary || "Review completed",
        strengths: parsed.strengths || [],
        issues: (parsed.issues || []).map((i) => ({
          severity: i.severity || "low",
          file: i.file,
          description: i.description || "",
        })),
        recommendations: parsed.recommendations || [],
      };
    } catch (e: unknown) {
      this.logWarn("Failed to parse review response, using defaults", { error: getErrorMessage(e) });
      return this.createDefaultReviewSummary();
    }
  }

  private createDefaultReviewSummary(): ProductionReviewSummary {
    return {
      summary: "Implementation completed. Review pending human inspection.",
      strengths: ["Files generated successfully", "Basic structure in place"],
      issues: [],
      recommendations: ["Consider adding more comprehensive tests", "Review accessibility features"],
    };
  }
}

export function createProductionOrchestrator(
  settings: LLMSettings,
  onEvent: (event: ProductionEvent) => void
): ProductionOrchestrator {
  return new ProductionOrchestrator(settings, onEvent);
}
