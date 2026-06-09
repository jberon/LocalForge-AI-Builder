import { BaseService } from "../lib/base-service";
import logger from "../lib/logger";
import { eventBus } from "../lib/event-bus";
import { type RunResult, type ParsedError } from "./code-runner.service";
import { type RuntimeError } from "./feedback-manager.service";
import { storage } from "../storage";

import { RuntimeAutoFixEngine } from "./autofix/runtime-autofix";
import { StaticAutoFixEngine } from "./autofix/static-autofix";

export type {
  RuntimeErrorContext,
  CodePatch,
  FixAttempt,
  AutoFixSession,
  AutoFixStatus,
  RuntimeFixStrategy,
  FixContext,
  LLMFixFunction,
  LLMCodePatchFunction,
} from "./autofix/runtime-autofix";

export type {
  StaticFixAttempt,
  StaticFixResult,
  StaticFixSession,
  FixConfig,
  StaticFixStrategy,
  PreGenerationEnhancement,
  FixStatistics,
} from "./autofix/static-autofix";

import type {
  RuntimeErrorContext,
  CodePatch,
  FixContext,
  AutoFixSession,
  AutoFixStatus,
  LLMFixFunction,
  LLMCodePatchFunction,
} from "./autofix/runtime-autofix";

import type {
  StaticFixResult,
  FixConfig,
  StaticFixStrategy,
  PreGenerationEnhancement,
  FixStatistics,
} from "./autofix/static-autofix";

export interface UnifiedFixOptions {
  maxIterations?: number;
  filePath?: string;
  modelUsed?: string;
  staticConfig?: Partial<FixConfig>;
}

export interface UnifiedFixResult {
  staticResult?: StaticFixResult;
  runtimeSession?: AutoFixSession;
}

export interface UnifiedStats {
  runtime: {
    activeSessions: number;
  };
  static: FixStatistics;
}

interface UnifiedHistoryEntry {
  sessionId: string;
  timestamp: Date;
  filePath?: string;
  modelUsed?: string;
  projectId?: string;
  errorsFound: number;
  errorsFixed: number;
  attempts: number;
  success: boolean;
  strategies: string[];
  errorCategories: string[];
  fixType: "local" | "llm";
}

const DEFAULT_RETENTION_DAYS = 30;
const RETENTION_INTERVAL_MS = 60 * 60 * 1000;

class UnifiedAutoFixService extends BaseService {
  private runtimeEngine: RuntimeAutoFixEngine;
  private staticEngine: StaticAutoFixEngine;
  private retentionTimer: ReturnType<typeof setInterval> | null = null;
  private retentionDays: number;

  constructor() {
    super("UnifiedAutoFixService");
    this.retentionDays = parseInt(process.env.AUTOFIX_RETENTION_DAYS || "", 10) || DEFAULT_RETENTION_DAYS;
    this.runtimeEngine = new RuntimeAutoFixEngine();
    this.staticEngine = new StaticAutoFixEngine();
    this.listenForRuntimeCompletions();
    this.listenForStaticCompletions();
    this.startRetentionCleanup();
  }

  setRetentionDays(days: number): void {
    this.retentionDays = Math.max(1, Math.min(365, days));
    this.log("Retention period updated", { retentionDays: this.retentionDays });
  }

  getRetentionDays(): number {
    return this.retentionDays;
  }

  private listenForRuntimeCompletions(): void {
    eventBus.on("autofix:completed", (payload: {
      projectId: string;
      errorsFound: number;
      errorsFixed: number;
      success: boolean;
      fixType: string;
      strategies: string[];
      durationMs?: number | null;
      attempts?: number;
      source?: string;
    }) => {
      if (payload.source === "static") return;
      const now = Date.now();
      const sessionId = `runtime_${now}_${Math.random().toString(36).substr(2, 9)}`;
      this.persistHistoryEntry({
        id: sessionId,
        sessionId,
        projectId: payload.projectId,
        errorsFound: payload.errorsFound,
        errorsFixed: payload.errorsFixed,
        attempts: payload.attempts ?? 1,
        success: payload.success,
        strategies: payload.strategies,
        errorCategories: [],
        durationMs: payload.durationMs ?? null,
        fixType: payload.fixType as "local" | "llm",
        source: "runtime",
        createdAt: now,
      });
    });
  }

  private listenForStaticCompletions(): void {
    eventBus.on("autofix:completed", (payload: {
      projectId: string;
      errorsFound: number;
      errorsFixed: number;
      success: boolean;
      fixType: string;
      strategies: string[];
      errorCategories?: string[];
      durationMs?: number | null;
      attempts?: number;
      filePath?: string;
      modelUsed?: string;
      source?: string;
    }) => {
      if (payload.source !== "static") return;
      const now = Date.now();
      const sessionId = `static_${now}_${Math.random().toString(36).substr(2, 9)}`;
      this.persistHistoryEntry({
        id: sessionId,
        sessionId,
        projectId: payload.projectId,
        filePath: payload.filePath,
        modelUsed: payload.modelUsed,
        errorsFound: payload.errorsFound,
        errorsFixed: payload.errorsFixed,
        attempts: payload.attempts ?? 1,
        success: payload.success,
        strategies: payload.strategies,
        errorCategories: payload.errorCategories ?? [],
        durationMs: payload.durationMs ?? null,
        fixType: payload.fixType as "local" | "llm",
        source: "static",
        createdAt: now,
      });
    });
  }

  private async persistHistoryEntry(entry: {
    id: string;
    sessionId: string;
    projectId?: string;
    filePath?: string;
    modelUsed?: string;
    errorsFound: number;
    errorsFixed: number;
    attempts: number;
    success: boolean;
    strategies: unknown[];
    errorCategories: unknown[];
    fixType: string;
    durationMs?: number | null;
    source: string;
    createdAt: number;
  }): Promise<void> {
    try {
      await storage.createAutofixHistoryEntry({
        id: entry.id,
        sessionId: entry.sessionId,
        projectId: entry.projectId ?? null,
        filePath: entry.filePath ?? null,
        modelUsed: entry.modelUsed ?? null,
        errorsFound: entry.errorsFound,
        errorsFixed: entry.errorsFixed,
        attempts: entry.attempts,
        success: entry.success,
        strategies: entry.strategies,
        errorCategories: entry.errorCategories,
        fixType: entry.fixType,
        durationMs: entry.durationMs ?? null,
        source: entry.source,
        createdAt: entry.createdAt,
      });
    } catch (err) {
      this.log("Failed to persist autofix history entry", { error: String(err) });
    }
  }

  private startRetentionCleanup(): void {
    this.retentionTimer = setInterval(async () => {
      try {
        const cutoff = Date.now() - (this.retentionDays * 24 * 60 * 60 * 1000);
        const deleted = await storage.deleteAutofixHistoryBefore(cutoff);
        if (deleted > 0) {
          this.log("Retention cleanup removed old autofix entries", { deleted, retentionDays: this.retentionDays });
        }
      } catch (err) {
        this.log("Retention cleanup failed", { error: String(err) });
      }
    }, RETENTION_INTERVAL_MS);
  }

  async fixRuntime(
    projectId: string,
    options: { maxIterations?: number } = {}
  ): Promise<AutoFixSession> {
    logger.info("Unified: runtime fix", { service: this.serviceName, projectId });
    return this.runtimeEngine.fixRuntime(projectId, options);
  }

  fixStatic(
    code: string,
    options: { filePath?: string; modelUsed?: string; config?: Partial<FixConfig>; projectId?: string } = {}
  ): StaticFixResult {
    logger.info("Unified: static fix", { service: this.serviceName, filePath: options.filePath });
    const result = this.staticEngine.validateAndFix(code, options.filePath, options.modelUsed, options.config, options.projectId);
    if (result.errorsFound > 0 && options.projectId) {
      const LOCAL_STRATEGIES = ["syntax-targeted", "error-pattern-match", "import-resolution", "style-enforcement"];
      eventBus.emit("autofix:completed", {
        projectId: options.projectId,
        errorsFound: result.errorsFound,
        errorsFixed: result.errorsFixed,
        success: result.errorsFixed === result.errorsFound,
        fixType: (result.strategies ?? []).every((s: string) => LOCAL_STRATEGIES.includes(s)) ? "local" : "llm",
        strategies: result.strategies ?? [],
        errorCategories: result.errorCategories ?? [],
        durationMs: result.durationMs ?? null,
        attempts: result.totalAttempts ?? 1,
        filePath: result.filePath ?? options.filePath,
        modelUsed: result.modelUsed,
        source: "static",
      });
    }
    return result;
  }

  async fixAll(
    projectId: string,
    code: string,
    options: UnifiedFixOptions = {}
  ): Promise<UnifiedFixResult> {
    logger.info("Unified: fixAll (static then runtime)", { service: this.serviceName, projectId });

    const staticResult = this.fixStatic(code, {
      filePath: options.filePath,
      modelUsed: options.modelUsed,
      config: options.staticConfig,
      projectId,
    });

    const runtimeSession = await this.fixRuntime(projectId, {
      maxIterations: options.maxIterations,
    });

    return { staticResult, runtimeSession };
  }

  getStats(): UnifiedStats {
    return {
      runtime: { activeSessions: this.runtimeEngine.activeSessions },
      static: this.staticEngine.getStatistics(),
    };
  }

  setLLMFixFunction(fn: LLMFixFunction): void {
    this.runtimeEngine.setLLMFixFunction(fn);
  }

  setLLMCodePatchFunction(fn: LLMCodePatchFunction): void {
    this.runtimeEngine.setLLMCodePatchFunction(fn);
  }

  setProjectsBaseDir(dir: string): void {
    this.runtimeEngine.setProjectsBaseDir(dir);
  }

  async readFileContent(projectId: string, filePath: string): Promise<string | null> {
    return this.runtimeEngine.readFileContent(projectId, filePath);
  }

  async applyCodePatch(projectId: string, patch: CodePatch): Promise<boolean> {
    return this.runtimeEngine.applyCodePatch(projectId, patch);
  }

  async generateCodePatch(
    projectId: string,
    error: ParsedError,
    context: FixContext
  ): Promise<CodePatch | null> {
    return this.runtimeEngine.generateCodePatch(projectId, error, context);
  }

  applyFixToCode(code: string, patch: CodePatch): string {
    return this.runtimeEngine.applyFixToCode(code, patch);
  }

  async startAutoFixSession(
    projectId: string,
    options: { maxIterations?: number } = {}
  ): Promise<AutoFixSession> {
    return this.runtimeEngine.startAutoFixSession(projectId, options);
  }

  async runFixLoop(
    sessionId: string,
    validateFn: () => Promise<RunResult>,
    applyFixFn: (fix: string, error: ParsedError) => Promise<boolean>
  ): Promise<AutoFixSession> {
    return this.runtimeEngine.runFixLoop(sessionId, validateFn, applyFixFn);
  }

  getSession(sessionId: string): AutoFixSession | undefined {
    return this.runtimeEngine.getSession(sessionId);
  }

  getSessionStatus(sessionId: string): {
    status: AutoFixStatus;
    progress: number;
    resolved: number;
    unresolved: number;
  } | null {
    return this.runtimeEngine.getSessionStatus(sessionId);
  }

  cancelSession(sessionId: string): void {
    this.runtimeEngine.cancelSession(sessionId);
  }

  clearSession(sessionId: string): void {
    this.runtimeEngine.clearSession(sessionId);
  }

  async collectRuntimeErrors(projectId: string): Promise<RuntimeErrorContext> {
    return this.runtimeEngine.collectRuntimeErrors(projectId);
  }

  buildRuntimeErrorPrompt(
    basePrompt: string,
    errorContext: RuntimeErrorContext,
    fileContents: Map<string, string>,
    modelName?: string
  ): string {
    return this.runtimeEngine.buildRuntimeErrorPrompt(basePrompt, errorContext, fileContents, modelName);
  }

  parsedErrorToRuntimeError(error: ParsedError, projectId: string): RuntimeError {
    return this.runtimeEngine.parsedErrorToRuntimeError(error, projectId);
  }

  async runEnhancedAutoFix(
    projectId: string,
    options: {
      maxIterations?: number;
      modelName?: string;
      onProgress?: (status: string, iteration: number) => void;
    } = {}
  ): Promise<AutoFixSession> {
    return this.runtimeEngine.runEnhancedAutoFix(projectId, options);
  }

  parseCodePatches(response: string): CodePatch[] {
    return this.runtimeEngine.parseCodePatches(response);
  }

  formatErrorsForLLM(errors: ParsedError[], maxTokens: number = 2000): string {
    return this.runtimeEngine.formatErrorsForLLM(errors, maxTokens);
  }

  configure(config: Partial<FixConfig>): void {
    this.staticEngine.configure(config);
  }

  getConfig(): FixConfig {
    return this.staticEngine.getConfig();
  }

  enhancePreGeneration(
    prompt: string,
    modelName?: string,
    taskType: string = "build",
    fileTypes: string[] = []
  ): PreGenerationEnhancement {
    return this.staticEngine.enhancePreGeneration(prompt, modelName, taskType, fileTypes);
  }

  validateAndFix(
    code: string,
    filePath?: string,
    modelUsed?: string,
    config?: Partial<FixConfig>,
    projectId?: string
  ): StaticFixResult {
    return this.fixStatic(code, { filePath, modelUsed, config, projectId });
  }

  buildFixPrompt(
    code: string,
    errors: Array<{ line: number; message: string; severity: string }>,
    strategy: StaticFixStrategy,
    modelUsed?: string
  ): string {
    return this.staticEngine.buildFixPrompt(code, errors, strategy, modelUsed);
  }

  async getFixHistory(limit: number = 50, projectId?: string, options?: { offset?: number; since?: number; until?: number }): Promise<UnifiedHistoryEntry[]> {
    try {
      const dbEntries = await storage.getAutofixHistory({
        projectId,
        limit,
        offset: options?.offset,
        since: options?.since,
        until: options?.until,
      });
      return dbEntries.map(e => ({
        sessionId: e.sessionId,
        timestamp: new Date(e.createdAt),
        filePath: e.filePath ?? undefined,
        modelUsed: e.modelUsed ?? undefined,
        projectId: e.projectId ?? undefined,
        errorsFound: e.errorsFound,
        errorsFixed: e.errorsFixed,
        attempts: e.attempts,
        success: e.success,
        strategies: (e.strategies as string[]) ?? [],
        errorCategories: (e.errorCategories as string[]) ?? [],
        fixType: (e.fixType as "local" | "llm") ?? "local",
      }));
    } catch (err) {
      this.log("Failed to read fix history from DB, falling back to in-memory", { error: String(err) });
      const LOCAL_STRATEGIES = ["syntax-targeted", "error-pattern-match", "import-resolution", "style-enforcement"];
      const staticHistory = this.staticEngine.getFixHistory(500, projectId).map(entry => ({
        ...entry,
        fixType: (entry.strategies.every((s: string) => LOCAL_STRATEGIES.includes(s)) ? "local" : "llm") as "local" | "llm",
        errorCategories: entry.errorCategories || [],
      }));
      return staticHistory.slice(-limit);
    }
  }

  getStatistics(): FixStatistics {
    return this.staticEngine.getStatistics();
  }

  clearHistory(): void {
    this.staticEngine.clearHistory();
  }

  destroy(): void {
    if (this.retentionTimer) {
      clearInterval(this.retentionTimer);
      this.retentionTimer = null;
    }
    this.runtimeEngine.destroy();
    this.staticEngine.destroy();
    this.log("UnifiedAutoFixService destroyed");
  }
}

export const unifiedAutoFixService = new UnifiedAutoFixService();
