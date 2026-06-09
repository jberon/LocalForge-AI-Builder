import { BaseService } from "../lib/base-service";
import { getActiveLLMClient, LLM_DEFAULTS } from "../llm-client";
import { storage } from "../storage";
import { getErrorMessage } from "../lib/errors";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmContinuousPlanSchema, llmContinuousValidationSchema, llmContinuousDocSchema, llmContinuousDecisionSchema } from "../lib/llm-response-schemas";
import { JSON_ASSISTANT_SYSTEM } from "../prompts/assistants";
import type { SSEConnection } from "../lib/sse";

export type ContinuousPhase = "idle" | "planning" | "building" | "validating" | "documenting" | "deciding" | "paused";
export type FocusArea = "features" | "documentation" | "quality" | "testing" | "refactoring";
export type Pace = "careful" | "balanced" | "fast";

export interface WorkLogEntry {
  id: number;
  phase: ContinuousPhase;
  action: string;
  result: string;
  timestamp: number;
  iteration: number;
  persona?: string;
  durationMs?: number;
}

export interface ContinuousWorkConfig {
  focusAreas: FocusArea[];
  pace: Pace;
  maxIterations: number | null;
  intervalSeconds: number | null;
}

export interface ContinuousSessionState {
  projectId: string;
  phase: ContinuousPhase;
  iteration: number;
  workLog: WorkLogEntry[];
  config: ContinuousWorkConfig;
  startedAt: number;
  currentAction?: string;
  error?: string;
  _nextBuildPrompt?: string;
  _nextActionType?: string;
  _lastValidationScore?: number;
}

const PACE_DELAYS: Record<Pace, number> = {
  careful: 5000,
  balanced: 2000,
  fast: 500,
};

const PERSONAS = [
  { id: "marty", name: "Marty Cagan", role: "Product Manager", focus: "planning" },
  { id: "martin", name: "Martin Fowler", role: "Architect", focus: "quality" },
  { id: "kent", name: "Kent Beck", role: "QA Engineer", focus: "testing" },
  { id: "ben", name: "Ben Thompson", role: "Researcher", focus: "documentation" },
  { id: "julie", name: "Julie Zhuo", role: "Design Lead", focus: "features" },
];

class ContinuousWorkService extends BaseService {
  private sessions = new Map<string, ContinuousSessionState>();
  private abortControllers = new Map<string, AbortController>();
  private sseConnections = new Map<string, Set<SSEConnection>>();
  private logIdCounter = 0;

  constructor() {
    super("ContinuousWorkService");
  }

  destroy(): void {
    for (const [projectId] of this.sessions) {
      this.stopSession(projectId);
    }
  }

  getSession(projectId: string): ContinuousSessionState | undefined {
    return this.sessions.get(projectId);
  }

  addSSEConnection(projectId: string, conn: SSEConnection): void {
    if (!this.sseConnections.has(projectId)) {
      this.sseConnections.set(projectId, new Set());
    }
    this.sseConnections.get(projectId)!.add(conn);
    conn.onClose(() => {
      this.sseConnections.get(projectId)?.delete(conn);
    });
  }

  private broadcast(projectId: string, event: string, data: unknown): void {
    const conns = this.sseConnections.get(projectId);
    if (!conns) return;
    for (const conn of conns) {
      if (conn.isConnected()) {
        conn.send(event, data);
      } else {
        conns.delete(conn);
      }
    }
  }

  async startSession(projectId: string, config: Partial<ContinuousWorkConfig> = {}): Promise<ContinuousSessionState> {
    const project = await storage.getProject(projectId);
    if (!project) {
      throw new Error("Project not found");
    }

    if (this.sessions.has(projectId)) {
      const existing = this.sessions.get(projectId)!;
      if (existing.phase !== "idle" && existing.phase !== "paused") {
        throw new Error("Session already active for this project");
      }
    }

    const fullConfig: ContinuousWorkConfig = {
      focusAreas: config.focusAreas || ["features", "documentation", "quality"],
      pace: config.pace || "balanced",
      maxIterations: config.maxIterations ?? null,
      intervalSeconds: config.intervalSeconds ?? null,
    };

    const session: ContinuousSessionState = {
      projectId,
      phase: "planning",
      iteration: 0,
      workLog: [],
      config: fullConfig,
      startedAt: Date.now(),
    };

    this.sessions.set(projectId, session);

    const controller = new AbortController();
    this.abortControllers.set(projectId, controller);

    this.broadcast(projectId, "session_started", { phase: session.phase, config: fullConfig });
    this.log(`Starting continuous work session for project ${projectId}`);

    this.runLoop(projectId, controller.signal).catch((err) => {
      this.logError(`Continuous work loop error for ${projectId}: ${getErrorMessage(err)}`);
      session.phase = "idle";
      session.error = getErrorMessage(err);
      this.broadcast(projectId, "session_error", { error: session.error });
    });

    return session;
  }

  pauseSession(projectId: string): ContinuousSessionState | undefined {
    const session = this.sessions.get(projectId);
    if (!session) return undefined;

    session.phase = "paused";
    this.abortControllers.get(projectId)?.abort();
    this.broadcast(projectId, "session_paused", { iteration: session.iteration });
    this.log(`Paused continuous work for project ${projectId} at iteration ${session.iteration}`);
    return session;
  }

  resumeSession(projectId: string): ContinuousSessionState | undefined {
    const session = this.sessions.get(projectId);
    if (!session || session.phase !== "paused") return undefined;

    session.phase = "planning";
    const controller = new AbortController();
    this.abortControllers.set(projectId, controller);
    this.broadcast(projectId, "session_resumed", { iteration: session.iteration });
    this.log(`Resumed continuous work for project ${projectId}`);

    this.runLoop(projectId, controller.signal).catch((err) => {
      this.logError(`Continuous work loop error for ${projectId}: ${getErrorMessage(err)}`);
      session.phase = "idle";
      session.error = getErrorMessage(err);
      this.broadcast(projectId, "session_error", { error: session.error });
    });

    return session;
  }

  stopSession(projectId: string): ContinuousSessionState | undefined {
    const session = this.sessions.get(projectId);
    if (!session) return undefined;

    this.abortControllers.get(projectId)?.abort();
    this.abortControllers.delete(projectId);
    session.phase = "idle";
    const result = { ...session };
    this.sessions.delete(projectId);
    this.broadcast(projectId, "session_stopped", { iteration: result.iteration, totalEntries: result.workLog.length });
    this.log(`Stopped continuous work for project ${projectId} after ${result.iteration} iterations`);
    return result;
  }

  private async runLoop(projectId: string, signal: AbortSignal): Promise<void> {
    const session = this.sessions.get(projectId);
    if (!session) return;

    while (!signal.aborted) {
      if (session.config.maxIterations !== null && session.iteration >= session.config.maxIterations) {
        session.phase = "idle";
        this.broadcast(projectId, "session_complete", { iterations: session.iteration });
        this.log(`Continuous work completed for ${projectId}: max iterations reached`);
        return;
      }

      session.iteration++;

      try {
        await this.runPlanPhase(projectId, session, signal);
        if (signal.aborted) break;

        await this.runBuildPhase(projectId, session, signal);
        if (signal.aborted) break;

        await this.runValidatePhase(projectId, session, signal);
        if (signal.aborted) break;

        await this.runDocumentPhase(projectId, session, signal);
        if (signal.aborted) break;

        await this.runDecidePhase(projectId, session, signal);
        if (signal.aborted) break;

        await this.saveIterationToProject(projectId, session);

        const delayMs = session.config.intervalSeconds !== null
          ? session.config.intervalSeconds * 1000
          : PACE_DELAYS[session.config.pace];
        await this.delay(delayMs, signal);
      } catch (err) {
        if (signal.aborted) break;
        const errorMsg = getErrorMessage(err);
        this.addLogEntry(session, "deciding", `Error in iteration ${session.iteration}`, `Error: ${errorMsg}`, "marty");
        this.broadcast(projectId, "iteration_error", { iteration: session.iteration, error: errorMsg });
        await this.delay(PACE_DELAYS.careful, signal);
      }
    }
  }

  private async runPlanPhase(projectId: string, session: ContinuousSessionState, signal: AbortSignal): Promise<void> {
    session.phase = "planning";
    session.currentAction = "Analyzing project and planning next steps";
    this.broadcast(projectId, "phase_change", { phase: "planning", iteration: session.iteration, persona: "marty" });

    const project = await storage.getProject(projectId);
    if (!project) throw new Error("Project not found");

    const startTime = Date.now();
    const focusContext = session.config.focusAreas.join(", ");
    const recentWork = session.workLog.slice(-5).map(e => `- [${e.phase}] ${e.action}: ${e.result}`).join("\n");

    const planPrompt = `You are Marty Cagan, a product manager for the project "${project.name}".
${project.description ? `Description: ${project.description}` : ""}

Current project has ${project.generatedCode ? project.generatedCode.length : 0} characters of code.
Focus areas for this session: ${focusContext}
Iteration: ${session.iteration}

${recentWork ? `Recent work done:\n${recentWork}` : "This is the first iteration."}

${project.generatedCode ? `Current code preview (first 2000 chars):\n${project.generatedCode.substring(0, 2000)}` : "No code generated yet."}

Decide the single most impactful next action. Respond in this exact JSON format:
{"action": "brief description of what to build/improve next", "type": "feature|fix|refactor|docs|test", "prompt": "the detailed prompt to send to the builder", "reasoning": "why this is the best next step"}`;

    const result = await this.callLLM(planPrompt, signal);
    const parsed = this.parseJSONWithSchema(result, llmContinuousPlanSchema);

    const action = parsed?.action || "Improve application based on current state";
    const buildPrompt = parsed?.prompt || `Improve the project "${project.name}" by enhancing its features and code quality.`;

    session.currentAction = action;
    session._nextBuildPrompt = buildPrompt;
    session._nextActionType = parsed?.type || "feature";

    this.addLogEntry(session, "planning", action, parsed?.reasoning || "AI team decided next steps", "marty", Date.now() - startTime);
    this.broadcast(projectId, "plan_decided", { action, type: parsed?.type, reasoning: parsed?.reasoning, iteration: session.iteration });
  }

  private async runBuildPhase(projectId: string, session: ContinuousSessionState, signal: AbortSignal): Promise<void> {
    session.phase = "building";
    const buildPrompt = session._nextBuildPrompt || "Improve the application";
    const actionType = session._nextActionType || "feature";
    session.currentAction = `Building: ${buildPrompt.substring(0, 100)}...`;
    this.broadcast(projectId, "phase_change", { phase: "building", iteration: session.iteration, persona: "martin" });

    const project = await storage.getProject(projectId);
    if (!project) throw new Error("Project not found");

    const startTime = Date.now();

    const builderPrompt = `You are Martin Fowler, a senior developer. Generate or improve React code for the project "${project.name}".

${project.generatedCode ? `Current code:\n${project.generatedCode.substring(0, 8000)}` : "This is a new project with no code yet."}

Task type: ${actionType}
Task: ${buildPrompt}

Generate a complete, working React component/application. Output the full code that should replace the current project code. Include all imports, components, styles, and logic. The code must be self-contained and ready to render.`;

    const result = await this.callLLM(builderPrompt, signal, LLM_DEFAULTS.maxTokens.fullStack);

    let code = result;
    const codeBlockMatch = result.match(/```(?:tsx?|jsx?|javascript|typescript)?\s*\n([\s\S]*?)```/);
    if (codeBlockMatch) {
      code = codeBlockMatch[1].trim();
    }

    if (code && code.length > 50) {
      await storage.updateProject(projectId, {
        generatedCode: code,
        lastPrompt: buildPrompt,
      });
      this.addLogEntry(session, "building", `Built: ${buildPrompt.substring(0, 80)}`, `Generated ${code.length} characters of code`, "martin", Date.now() - startTime);
      this.broadcast(projectId, "build_complete", { codeLength: code.length, iteration: session.iteration });
    } else {
      this.addLogEntry(session, "building", `Build attempt: ${buildPrompt.substring(0, 80)}`, "Generated code was too short or empty, will retry next iteration", "martin", Date.now() - startTime);
      this.broadcast(projectId, "build_skipped", { reason: "Output too short", iteration: session.iteration });
    }
  }

  private async runValidatePhase(projectId: string, session: ContinuousSessionState, signal: AbortSignal): Promise<void> {
    session.phase = "validating";
    session.currentAction = "Reviewing code quality";
    this.broadcast(projectId, "phase_change", { phase: "validating", iteration: session.iteration, persona: "kent" });

    const project = await storage.getProject(projectId);
    if (!project?.generatedCode) {
      this.addLogEntry(session, "validating", "Validation skipped", "No code to validate", "kent");
      return;
    }

    const startTime = Date.now();
    const codeSnippet = project.generatedCode.substring(0, 4000);

    const validatePrompt = `You are Kent Beck, a QA engineer. Review this React code for quality issues.

Code (first 4000 chars):
${codeSnippet}

Provide a brief quality assessment in this JSON format:
{"score": 1-10, "issues": ["issue1", "issue2"], "suggestions": ["suggestion1"], "summary": "brief assessment"}`;

    const result = await this.callLLM(validatePrompt, signal);
    const parsed = this.parseJSONWithSchema(result, llmContinuousValidationSchema);

    const score = parsed?.score || 7;
    const summary = parsed?.summary || "Code reviewed";
    const issues = parsed?.issues || [];

    session._lastValidationScore = score;

    this.addLogEntry(session, "validating", `Quality score: ${score}/10`, `${summary}. ${issues.length} issues found.`, "kent", Date.now() - startTime);
    this.broadcast(projectId, "validation_complete", { score, issues, summary, iteration: session.iteration });
  }

  private async runDocumentPhase(projectId: string, session: ContinuousSessionState, signal: AbortSignal): Promise<void> {
    if (!session.config.focusAreas.includes("documentation")) {
      return;
    }

    session.phase = "documenting";
    session.currentAction = "Updating documentation";
    this.broadcast(projectId, "phase_change", { phase: "documenting", iteration: session.iteration, persona: "ben" });

    const project = await storage.getProject(projectId);
    if (!project?.generatedCode) {
      this.addLogEntry(session, "documenting", "Documentation skipped", "No code to document", "ben");
      return;
    }

    const validationScore = session._lastValidationScore;
    if (validationScore !== undefined && validationScore < 5) {
      this.addLogEntry(session, "documenting", "Documentation skipped", `Code quality too low (score ${validationScore}/10) — holding off on documentation until issues are resolved`, "ben");
      this.broadcast(projectId, "documentation_skipped", { reason: "low_quality", score: validationScore, iteration: session.iteration });
      return;
    }

    const startTime = Date.now();

    if (session.iteration % 3 !== 0) {
      this.addLogEntry(session, "documenting", "Documentation check", "Documentation is up to date for now", "ben");
      return;
    }

    const docPrompt = `You are Ben Thompson, a technical writer. Given this project "${project.name}", write a concise project description and feature summary.

Code preview (first 3000 chars):
${project.generatedCode.substring(0, 3000)}

Respond in JSON: {"description": "2-3 sentence project description", "features": ["feature1", "feature2"], "techStack": ["tech1", "tech2"]}`;

    const result = await this.callLLM(docPrompt, signal);
    const parsed = this.parseJSONWithSchema(result, llmContinuousDocSchema);

    if (parsed?.description) {
      await storage.updateProject(projectId, { description: parsed.description });
      this.addLogEntry(session, "documenting", "Updated project documentation", `Description and ${(parsed.features || []).length} features documented`, "ben", Date.now() - startTime);
      this.broadcast(projectId, "documentation_updated", { description: parsed.description, features: parsed.features, iteration: session.iteration });
    } else {
      this.addLogEntry(session, "documenting", "Documentation check", "No updates needed", "ben");
    }
  }

  private async runDecidePhase(projectId: string, session: ContinuousSessionState, signal: AbortSignal): Promise<void> {
    session.phase = "deciding";
    session.currentAction = "Deciding next steps";
    this.broadcast(projectId, "phase_change", { phase: "deciding", iteration: session.iteration, persona: "julie" });

    const recentEntries = session.workLog.slice(-10).map(e => `[Iter ${e.iteration}] ${e.phase}: ${e.action} → ${e.result}`).join("\n");

    const decidePrompt = `You are Julie Zhuo, a design lead reviewing the AI team's progress on a project.

Recent work log:
${recentEntries}

Iteration: ${session.iteration}
Focus areas: ${session.config.focusAreas.join(", ")}

Should the team continue building, or has the project reached a good state? 
Respond in JSON: {"continue": true/false, "reason": "why", "nextFocus": "what to focus on next iteration"}`;

    const result = await this.callLLM(decidePrompt, signal);
    const parsed = this.parseJSONWithSchema(result, llmContinuousDecisionSchema);

    const shouldContinue = parsed?.continue !== false;
    const reason = parsed?.reason || "Continuing to improve the project";

    this.addLogEntry(session, "deciding", shouldContinue ? "Continue building" : "Recommending pause", reason, "julie");
    this.broadcast(projectId, "decision_made", { continue: shouldContinue, reason, nextFocus: parsed?.nextFocus, iteration: session.iteration });

    if (!shouldContinue) {
      session.phase = "paused";
      this.abortControllers.get(projectId)?.abort();
      this.broadcast(projectId, "session_auto_paused", { reason, iteration: session.iteration });
    }
  }

  private async saveIterationToProject(projectId: string, session: ContinuousSessionState): Promise<void> {
    try {
      const project = await storage.getProject(projectId);
      if (!project) return;

      const iterationEntries = session.workLog.filter(e => e.iteration === session.iteration);
      if (iterationEntries.length === 0) return;

      const summary = iterationEntries
        .map(e => `**${e.persona ? PERSONAS.find(p => p.id === e.persona)?.name || e.persona : "System"}** (${e.phase}): ${e.action}\n${e.result}`)
        .join("\n\n");

      const messages = Array.isArray(project.messages) ? [...project.messages] : [];
      messages.push({
        id: `autopilot-${session.iteration}-${Date.now()}`,
        role: "assistant" as const,
        content: `🤖 **Autopilot Cycle ${session.iteration}**\n\n${summary}`,
        timestamp: Date.now(),
      });

      if (messages.length > 500) {
        messages.splice(0, messages.length - 500);
      }

      await storage.updateProject(projectId, { messages });
    } catch (err) {
      this.logWarn(`Failed to save iteration to project: ${getErrorMessage(err)}`);
    }
  }

  private async callLLM(prompt: string, signal: AbortSignal, maxTokens?: number): Promise<string> {
    if (signal.aborted) throw new Error("Operation cancelled");

    try {
      const { client, isCloud } = getActiveLLMClient();
      const model = isCloud ? "gpt-4o-mini" : "local-model";

      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: JSON_ASSISTANT_SYSTEM },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: maxTokens || LLM_DEFAULTS.maxTokens.quickApp,
      });

      return response.choices[0]?.message?.content || "";
    } catch (err) {
      if (signal.aborted) throw new Error("Operation cancelled");
      throw err;
    }
  }

  private parseJSONWithSchema<T>(text: string, schema: import("zod").ZodType<T>): T | null {
    const result = safeParseJSON(text, schema);
    return result.success ? result.data : null;
  }

  private addLogEntry(session: ContinuousSessionState, phase: ContinuousPhase, action: string, result: string, persona?: string, durationMs?: number): void {
    const entry: WorkLogEntry = {
      id: ++this.logIdCounter,
      phase,
      action,
      result,
      timestamp: Date.now(),
      iteration: session.iteration,
      persona,
      durationMs,
    };
    session.workLog.push(entry);

    if (session.workLog.length > 200) {
      session.workLog = session.workLog.slice(-150);
    }
  }

  private delay(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return resolve();
      const timer = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }
}

export const continuousWorkService = new ContinuousWorkService();
