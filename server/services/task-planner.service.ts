import { BaseService } from "../lib/base-service";
import { getActiveLLMClient, getCloudSettings, LLM_DEFAULTS } from "../llm-client";
import { storage } from "../storage";
import { getErrorMessage } from "../lib/errors";
import { safeParseJSON } from "./orchestrator/json-parser";
import { llmTaskPlanResponseSchema } from "../lib/llm-response-schemas";
import { TASK_PLANNER_SYSTEM } from "../prompts/assistants";
import { eventBus } from "../lib/event-bus";
import logger from "../lib/logger";
import type { SSEConnection } from "../lib/sse";
import type { ProjectTask } from "@shared/schema";

export interface PlanningJob {
  taskId: string;
  projectId: string;
  status: "queued" | "planning" | "completed" | "failed";
  startedAt?: number;
  completedAt?: number;
  error?: string;
}

class TaskPlannerService extends BaseService {
  private readonly logger = logger;
  private activeJobs = new Map<string, PlanningJob>();
  private sseConnections = new Map<string, Set<SSEConnection>>();
  private abortControllers = new Map<string, AbortController>();
  private generationActive = new Set<string>();
  private pendingPlanQueue: Array<{ projectId: string; taskId: string }> = [];
  private eventUnsubs: Array<() => void> = [];

  constructor() {
    super("TaskPlannerService");
    this.registerEventListeners();
  }

  destroy(): void {
    for (const [taskId] of this.abortControllers) {
      this.cancelPlanning(taskId);
    }
    for (const unsub of this.eventUnsubs) {
      unsub();
    }
    this.eventUnsubs = [];
  }

  private registerEventListeners(): void {
    const onGenStarted = (payload: { projectId: string }) => {
      this.generationActive.add(payload.projectId);
      this.logger.debug("Generation started, planning runs at reduced priority", { projectId: payload.projectId });
    };

    const onGenCompleted = (payload: { projectId: string }) => {
      this.generationActive.delete(payload.projectId);
      this.logger.info("Generation completed, checking for unplanned tasks", { projectId: payload.projectId });
      this.autoCompleteBuildingTask(payload.projectId).catch(err => {
        this.logger.warn("Failed to auto-complete building task", { error: getErrorMessage(err) });
      });
      this.planUnplannedTasks(payload.projectId);
    };

    const onGenFailed = (payload: { projectId: string }) => {
      this.generationActive.delete(payload.projectId);
      this.revertBuildingTask(payload.projectId).catch(err => {
        this.logger.warn("Failed to revert building task", { error: getErrorMessage(err) });
      });
      this.planUnplannedTasks(payload.projectId);
    };

    this.eventUnsubs.push(eventBus.on("generation:started", onGenStarted));
    this.eventUnsubs.push(eventBus.on("generation:completed", onGenCompleted));
    this.eventUnsubs.push(eventBus.on("generation:failed", onGenFailed));
  }

  isGenerationActive(projectId: string): boolean {
    return this.generationActive.has(projectId);
  }

  requestPlanning(projectId: string, taskId: string): void {
    if (this.activeJobs.has(taskId)) {
      this.logger.debug("Planning already in progress for task", { taskId });
      return;
    }

    const activeForProject = Array.from(this.activeJobs.values()).filter(
      j => j.projectId === projectId && j.status === "planning"
    );
    if (activeForProject.length >= 1 && this.generationActive.has(projectId)) {
      this.logger.info("Queuing planning (1 already active during build)", { projectId, taskId });
      if (!this.pendingPlanQueue.some(p => p.taskId === taskId)) {
        this.pendingPlanQueue.push({ projectId, taskId });
      }
      return;
    }

    const lowPriority = this.generationActive.has(projectId);
    this.planTask(projectId, taskId, lowPriority).then(() => {
      this.drainNextPending(projectId);
    }).catch(err => {
      this.logger.warn("Planning request failed", { taskId, error: getErrorMessage(err) });
      this.drainNextPending(projectId);
    });
  }

  private drainNextPending(projectId: string): void {
    const idx = this.pendingPlanQueue.findIndex(p => p.projectId === projectId);
    if (idx !== -1) {
      const next = this.pendingPlanQueue.splice(idx, 1)[0];
      this.requestPlanning(next.projectId, next.taskId);
    }
  }

  private async autoCompleteBuildingTask(projectId: string): Promise<void> {
    const tasks = await storage.getProjectTasks(projectId);
    const buildingTask = tasks.find(t => t.status === "building");
    if (buildingTask) {
      await storage.updateProjectTask(buildingTask.id, { status: "done" });
      this.broadcast(projectId, "task_completed", { taskId: buildingTask.id, title: buildingTask.title });
      this.logger.info("Auto-completed building task", { taskId: buildingTask.id, projectId });
    }
  }

  private async revertBuildingTask(projectId: string): Promise<void> {
    const tasks = await storage.getProjectTasks(projectId);
    const buildingTask = tasks.find(t => t.status === "building");
    if (buildingTask) {
      await storage.updateProjectTask(buildingTask.id, { status: "planned" });
      this.broadcast(projectId, "task_reverted", { taskId: buildingTask.id, title: buildingTask.title });
      this.logger.info("Reverted building task to planned after generation failure", { taskId: buildingTask.id, projectId });
    }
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

  getActiveJobs(): PlanningJob[] {
    return Array.from(this.activeJobs.values());
  }

  getJob(taskId: string): PlanningJob | undefined {
    return this.activeJobs.get(taskId);
  }

  cancelPlanning(taskId: string): boolean {
    const controller = this.abortControllers.get(taskId);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(taskId);
    }
    const job = this.activeJobs.get(taskId);
    if (job && (job.status === "queued" || job.status === "planning")) {
      job.status = "failed";
      job.error = "Cancelled";
      job.completedAt = Date.now();
      return true;
    }
    return false;
  }

  async planUnplannedTasks(projectId: string): Promise<void> {
    try {
      const tasks = await storage.getProjectTasks(projectId);
      const draftTasks = tasks.filter(
        (t) => t.status === "draft" && !this.activeJobs.has(t.id)
      );
      for (const task of draftTasks) {
        this.planTask(projectId, task.id).catch((err) => {
          this.logger.warn("Background planning failed for task", {
            taskId: task.id,
            error: getErrorMessage(err),
          });
        });
      }
      if (draftTasks.length > 0) {
        this.logger.info("Auto-triggered background planning", {
          projectId,
          count: draftTasks.length,
        });
      }
    } catch (err) {
      this.logger.warn("Failed to check for unplanned tasks", {
        projectId,
        error: getErrorMessage(err),
      });
    }
  }

  async planTask(projectId: string, taskId: string, lowPriority = false): Promise<void> {
    const task = await storage.getProjectTask(taskId);
    if (!task) {
      this.logger.warn("Task not found for planning", { taskId });
      return;
    }

    const project = await storage.getProject(projectId);
    if (!project) {
      this.logger.warn("Project not found for planning", { projectId });
      return;
    }

    const job: PlanningJob = {
      taskId,
      projectId,
      status: "planning",
      startedAt: Date.now(),
    };
    this.activeJobs.set(taskId, job);

    const abortController = new AbortController();
    this.abortControllers.set(taskId, abortController);

    try {
      await storage.updateProjectTask(taskId, { status: "planning" });
    } catch (statusErr) {
      this.logger.warn("Failed to set planning status", { taskId, error: getErrorMessage(statusErr) });
    }
    this.broadcast(projectId, "planning_started", { taskId, title: task.title });

    try {
      const { client: llmClient, isCloud } = getActiveLLMClient();
      if (!llmClient) {
        throw new Error("No LLM client available");
      }

      const codeContext = this.buildCodeContext(project);
      const userPrompt = this.buildPlanningPrompt(task, codeContext);

      this.logger.info("Starting LLM planning", { taskId, lowPriority });
      const response = await llmClient.chat.completions.create({
        model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : "local-model",
        messages: [
          { role: "system", content: TASK_PLANNER_SYSTEM },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.3,
        max_tokens: lowPriority ? 2048 : 4096,
      });

      if (abortController.signal.aborted) {
        return;
      }

      const content = response.choices?.[0]?.message?.content ?? "";
      this.broadcast(projectId, "planning_progress", {
        taskId,
        title: task.title,
        phase: "parsing",
      });

      const parsed = safeParseJSON(content, llmTaskPlanResponseSchema);

      if (parsed.success) {
        const instructions = parsed.data;
        await storage.updateProjectTask(taskId, {
          status: "planned",
          aiInstructions: instructions,
        });
        job.status = "completed";
        job.completedAt = Date.now();
        this.broadcast(projectId, "planning_complete", {
          taskId,
          title: task.title,
          instructions,
        });
        this.logger.info("Task planning completed", { taskId, steps: instructions.steps?.length ?? 0 });
      } else {
        throw new Error(`Failed to parse LLM planning response: ${parsed.error}`);
      }
    } catch (err) {
      if (abortController.signal.aborted) return;

      const errorMsg = getErrorMessage(err);
      job.status = "failed";
      job.error = errorMsg;
      job.completedAt = Date.now();

      try {
        await storage.updateProjectTask(taskId, { status: "draft" });
      } catch (storageErr) {
        this.logger.warn("Failed to reset task status", { taskId, error: getErrorMessage(storageErr) });
      }
      this.broadcast(projectId, "planning_failed", {
        taskId,
        title: task.title,
        error: errorMsg,
      });
      this.logger.error("Task planning failed", { taskId, error: errorMsg });
    } finally {
      this.abortControllers.delete(taskId);
      setTimeout(() => this.activeJobs.delete(taskId), 60_000);
    }
  }

  private buildCodeContext(project: { generatedCode?: string; generatedFiles?: any[]; name: string }): string {
    const parts: string[] = [];
    parts.push(`Project: ${project.name}`);

    if (project.generatedFiles && Array.isArray(project.generatedFiles) && project.generatedFiles.length > 0) {
      parts.push(`\nExisting files (${project.generatedFiles.length}):`);
      for (const file of project.generatedFiles.slice(0, 10)) {
        const preview = typeof file.content === "string"
          ? file.content.slice(0, 500)
          : "";
        parts.push(`\n--- ${file.path || file.name || "unknown"} ---\n${preview}`);
      }
    } else if (project.generatedCode) {
      parts.push(`\nExisting code:\n${project.generatedCode.slice(0, 3000)}`);
    }

    return parts.join("\n");
  }

  private buildPlanningPrompt(task: ProjectTask, codeContext: string): string {
    return `TASK TO PLAN:
Title: ${task.title}
Description: ${task.description || "(no description)"}

CURRENT PROJECT STATE:
${codeContext}

Generate detailed build instructions for implementing this task. Reference specific files and components from the existing project where applicable.`;
  }
}

export const taskPlannerService = new TaskPlannerService();
