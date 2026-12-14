import { getErrorMessage } from "../lib/errors";
import logger from "../lib/logger";
import { BaseService, ManagedMap } from "../lib/base-service";
import { generationTracker } from "./generation-tracker.service";
import { modelPoolManager } from "./model-pool-manager.service";
import { knowledgeSharing } from "./knowledge-sharing.service";
import * as os from "os";

import { AgentEventBus } from "./agent-queue/agent-event-bus";
import { JobPersistenceService } from "./agent-queue/job-persistence";
import { ExecutionEngine } from "./agent-queue/execution-engine";
import type { ExecutionDelegate } from "./agent-queue/execution-engine";
import { QUEUE_CONFIG } from "./agent-queue/queue-config";
import { CircuitBreakerService } from "./agent-queue/circuit-breaker";
import { calculateComplexityScore, selectModelAffinity } from "./agent-queue/complexity-scorer";
import type { AgentQueueEvents } from "./agent-queue/typed-emitter";
import { deadLetterQueue } from "./agent-queue/dead-letter-queue";
import { webhookService } from "./agent-queue/webhook-service";
import { codeVerifier } from "./agent-queue/code-verifier";
import { costTracker } from "./agent-queue/cost-tracker";
import { changeSummaryService } from "./agent-queue/change-summary";

export type { AgentJob, AgentEvent, ResourceInfo, QueueStats } from "@shared/agent-types";
import type { AgentJob, AgentEvent, ResourceInfo, QueueStats } from "@shared/agent-types";
import { bindVisitorContext, runAsGrantedRead } from "../lib/public-demo";

/** Jobs restored from the database have no visitor; run them unscoped. */
const runAsOperator = (fn: () => void) => runAsGrantedRead(fn);

export { calculateComplexityScore, selectModelAffinity } from "./agent-queue/complexity-scorer";

class ParallelAgentQueueService extends BaseService {
  private jobRunners = new Map<string, (fn: () => void) => void>();
  private eventBus = new AgentEventBus();
  private persistence = new JobPersistenceService();
  private executionEngine: ExecutionEngine;
  private jobs!: ManagedMap<string, AgentJob>;
  private completionTimes: number[] = [];
  private maxConcurrentOverride: number | null = null;
  private lastCpuUsage: { idle: number; total: number } | null = null;
  private activeAbortControllers!: ManagedMap<string, AbortController>;
  private draining = false;
  private noSlotAttempts!: ManagedMap<string, { count: number; firstAttemptAt: number }>;

  private static readonly NO_SLOT_MAX_ATTEMPTS = 120;
  private static readonly NO_SLOT_MAX_WAIT_MS = 7200000; // 2 hours
  private static readonly RESTORE_MAX_AGE_MS = 14400000; // 4 hours

  constructor() {
    super("ParallelAgentQueueService");
    this.jobs = this.createManagedMap<string, AgentJob>({ maxSize: 500, strategy: "fifo" });
    this.activeAbortControllers = this.createManagedMap<string, AbortController>({ maxSize: 500, strategy: "fifo" });
    this.noSlotAttempts = this.createManagedMap<string, { count: number; firstAttemptAt: number }>({ maxSize: 500, strategy: "lru" });
    const delegate: ExecutionDelegate = {
      updateJobProgress: (jobId, phase, progress, chunk) => this.updateJobProgress(jobId, phase, progress, chunk),
      completeJob: (jobId, tokensUsed) => this.completeJob(jobId, tokensUsed),
      failJob: (jobId, error) => this.failJob(jobId, error),
    };
    this.executionEngine = new ExecutionEngine(delegate);
  }

  on<K extends keyof AgentQueueEvents>(event: K, listener: (...args: AgentQueueEvents[K]) => void): void {
    this.eventBus.on(event, listener);
  }

  off<K extends keyof AgentQueueEvents>(event: K, listener: (...args: AgentQueueEvents[K]) => void): void {
    this.eventBus.off(event, listener);
  }

  private emit<K extends keyof AgentQueueEvents>(event: K, ...args: AgentQueueEvents[K]): void {
    this.eventBus.emit(event, ...args);
  }

  getMaxConcurrentAgents(): number {
    if (this.maxConcurrentOverride !== null) {
      return this.maxConcurrentOverride;
    }
    const totalMemGB = os.totalmem() / (1024 * 1024 * 1024);
    const cpuCores = os.cpus().length;
    if (totalMemGB >= 128) return Math.min(QUEUE_CONFIG.memoryThresholds.gb128, cpuCores);
    if (totalMemGB >= 64) return Math.min(QUEUE_CONFIG.memoryThresholds.gb64, cpuCores);
    if (totalMemGB >= 48) return Math.min(QUEUE_CONFIG.memoryThresholds.gb48, cpuCores);
    if (totalMemGB >= 32) return Math.min(QUEUE_CONFIG.memoryThresholds.gb32, cpuCores);
    if (totalMemGB >= 16) return QUEUE_CONFIG.memoryThresholds.gb16;
    return QUEUE_CONFIG.memoryThresholds.default;
  }

  setMaxConcurrent(max: number): void {
    this.maxConcurrentOverride = Math.max(1, Math.min(max, QUEUE_CONFIG.maxPriority));
    logger.info(`Max concurrent agents set to ${this.maxConcurrentOverride}`);
  }

  enqueue(projectId: string, projectName: string, prompt: string, priority: number = QUEUE_CONFIG.defaultPriority): AgentJob {
    const existing = this.getRunningJob(projectId);
    if (existing) {
      throw new Error(`Project ${projectId} already has an active job`);
    }

    const complexityScore = calculateComplexityScore(prompt);

    if (priority === QUEUE_CONFIG.defaultPriority) {
      priority = Math.max(1, Math.min(QUEUE_CONFIG.maxPriority, QUEUE_CONFIG.maxPriority - complexityScore + 1));
    }

    const preferredModel = selectModelAffinity(prompt) || null;

    const queuePosition = this.getQueuedJobs().length;

    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const job: AgentJob = {
      id,
      projectId,
      projectName,
      prompt,
      status: "queued",
      priority,
      queuedAt: Date.now(),
      startedAt: null,
      completedAt: null,
      slotId: null,
      model: null,
      error: null,
      tokensUsed: 0,
      streamChunks: [],
      phase: "Queued",
      estimatedTimeMs: this.estimateWaitTime(complexityScore, queuePosition),
      progress: 0,
      complexityScore,
      preferredModel,
      retryCount: 0,
      maxRetries: QUEUE_CONFIG.maxRetries,
    };

    this.jobs.set(id, job);
    // Jobs start later from whichever request drains the queue; keep each
    // job tied to the visitor (or operator) that queued it.
    this.jobRunners.set(id, bindVisitorContext((fn: () => void) => fn()));
    this.eventBus.addEvent(projectId, projectName, "queued", `Project "${projectName}" added to build queue`);

    logger.info(`Agent job enqueued`, { jobId: id, projectId, projectName, priority });

    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());

    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    this.processQueue();
    return job;
  }

  enqueueBatch(items: Array<{ projectId: string; projectName: string; prompt: string }>): {
    jobs: AgentJob[];
    skipped: Array<{ projectId: string; projectName: string; reason: string }>;
  } {
    const jobs: AgentJob[] = [];
    const skipped: Array<{ projectId: string; projectName: string; reason: string }> = [];
    for (let i = 0; i < items.length; i++) {
      try {
        const job = this.enqueue(items[i].projectId, items[i].projectName, items[i].prompt, QUEUE_CONFIG.defaultPriority - i * 0.1);
        jobs.push(job);
      } catch (err) {
        const reason = getErrorMessage(err);
        skipped.push({ projectId: items[i].projectId, projectName: items[i].projectName, reason });
        logger.warn(`Batch enqueue skipped project ${items[i].projectId}: ${reason}`);
      }
    }
    return { jobs, skipped };
  }

  cancel(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") return false;

    const controller = this.activeAbortControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.activeAbortControllers.delete(jobId);
    }

    this.noSlotAttempts.delete(jobId);

    job.status = "cancelled";
    job.completedAt = Date.now();
    job.phase = "Cancelled";
    this.eventBus.addEvent(job.projectId, job.projectName, "cancelled", `Build cancelled for "${job.projectName}"`);
    generationTracker.fail(job.projectId, "Cancelled by user");

    if (job.slotId) {
      modelPoolManager.releaseSlot(job.slotId, job.tokensUsed, `cancelled:${job.projectName}`);
      job.slotId = null;
    }

    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());

    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    webhookService.fire("cancelled", job).catch(err => logger.warn("Webhook fire failed", { jobId: job.id, error: getErrorMessage(err) }));

    this.processQueue();
    return true;
  }

  cancelByProject(projectId: string): boolean {
    const job = this.getActiveJob(projectId);
    if (!job) return false;
    return this.cancel(job.id);
  }

  updateJobProgress(jobId: string, phase: string, progress: number, chunk?: string): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return;

    job.phase = phase;
    job.progress = Math.min(100, Math.max(0, progress));
    if (chunk) {
      job.streamChunks.push(chunk);
      if (job.streamChunks.length > QUEUE_CONFIG.maxStreamChunks) {
        job.streamChunks = job.streamChunks.slice(-QUEUE_CONFIG.streamChunkTruncateAt);
      }
    }
    generationTracker.updatePhase(job.projectId, phase);

    this.emit("job:update", job);
  }

  completeJob(jobId: string, tokensUsed: number = 0): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return;

    this.noSlotAttempts.delete(jobId);

    const duration = Date.now() - (job.startedAt || Date.now());

    job.status = "completed";
    job.completedAt = Date.now();
    job.tokensUsed = tokensUsed;
    job.progress = 100;
    job.phase = "Completed";
    this.completionTimes.push(duration);
    if (this.completionTimes.length > QUEUE_CONFIG.completionTimesHistory) this.completionTimes = this.completionTimes.slice(-QUEUE_CONFIG.completionTimesHistory);

    this.eventBus.addEvent(job.projectId, job.projectName, "completed",
      `"${job.projectName}" build completed in ${Math.round(duration / 1000)}s`,
      { tokensUsed, durationMs: duration }
    );

    knowledgeSharing.recordFromCompletion(job.projectId, job.projectName, job.prompt);

    generationTracker.complete(job.projectId);

    if (job.generatedFiles && job.generatedFiles.length > 0) {
      const verification = codeVerifier.verify(job.generatedFiles);
      job.verification = verification;
      const summary = changeSummaryService.generateSummary(job.id, job.generatedFiles, job.prompt);
      job.changeSummary = summary;
    }

    if (tokensUsed > 0 && job.model) {
      costTracker.record(job.id, job.model, "auto", tokensUsed).catch(err => logger.warn("Cost tracking failed", { jobId: job.id, error: getErrorMessage(err) }));
    }

    if (job.slotId) {
      modelPoolManager.releaseSlot(job.slotId, tokensUsed, job.projectName);
      job.slotId = null;
    }

    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());

    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    webhookService.fire("completed", job).catch(err => logger.warn("Webhook fire failed", { jobId: job.id, error: getErrorMessage(err) }));

    this.processQueue();
  }

  failJob(jobId: string, error: string): void {
    const job = this.jobs.get(jobId);
    if (!job || (job.status !== "running" && job.status !== "queued")) return;

    this.noSlotAttempts.delete(jobId);

    job.status = "failed";
    job.completedAt = Date.now();
    job.error = error;
    job.phase = "Failed";

    this.eventBus.addEvent(job.projectId, job.projectName, "failed",
      `"${job.projectName}" build failed: ${error.slice(0, 100)}`
    );

    generationTracker.fail(job.projectId, error);

    if (job.slotId) {
      modelPoolManager.releaseSlot(job.slotId, job.tokensUsed, `failed:${job.projectName}`);
      job.slotId = null;
    }

    if (job.retryCount >= job.maxRetries) {
      deadLetterQueue.add(job, error).catch(err => logger.warn("DLQ persist failed", { jobId: job.id, error: getErrorMessage(err) }));
    }

    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());

    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    webhookService.fire("failed", job).catch(err => logger.warn("Webhook fire failed", { jobId: job.id, error: getErrorMessage(err) }));

    this.processQueue();
  }

  markJobRunning(jobId: string, slotId: string, model: string): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "queued") return;

    this.noSlotAttempts.delete(jobId);

    job.status = "running";
    job.startedAt = Date.now();
    job.slotId = slotId;
    job.model = model;
    job.phase = "Starting generation...";
    job.progress = 5;

    this.eventBus.addEvent(job.projectId, job.projectName, "started",
      `"${job.projectName}" started building with ${model}`,
      { slotId, model }
    );

    generationTracker.updatePhase(job.projectId, "Building...");

    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());
    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));
  }

  private processQueue(): void {
    if (this.draining) return;
    this.draining = true;

    try {
      const maxConcurrent = this.getMaxConcurrentAgents();
      const running = this.getRunningJobs();

      if (running.length >= maxConcurrent) return;

      const queued = this.getQueuedJobs();
      if (queued.length === 0) return;

      queued.sort((a, b) => b.priority - a.priority || a.queuedAt - b.queuedAt);

      const slotsAvailable = maxConcurrent - running.length;
      for (let i = 0; i < Math.min(slotsAvailable, queued.length); i++) {
        const job = queued[i];
        const runAsOwner = this.jobRunners.get(job.id) ?? runAsOperator;
        runAsOwner(() => { void this.tryStartJob(job); });
      }
    } finally {
      this.draining = false;
    }
  }

  private async tryStartJob(job: AgentJob): Promise<void> {
    try {
      const role: "planner" | "builder" | "reviewer" | "any" = job.preferredModel === "planner" ? "planner" : job.preferredModel === "reviewer" ? "reviewer" : "builder";
      const checkout = await modelPoolManager.checkout(role, undefined, 60000);
      if (!checkout) {
        const tracking = this.noSlotAttempts.get(job.id) || { count: 0, firstAttemptAt: Date.now() };
        tracking.count++;
        this.noSlotAttempts.set(job.id, tracking);

        const waitingMs = Date.now() - job.queuedAt;
        const shouldExpire = waitingMs > ParallelAgentQueueService.NO_SLOT_MAX_WAIT_MS
          || tracking.count > ParallelAgentQueueService.NO_SLOT_MAX_ATTEMPTS;

        if (shouldExpire) {
          logger.warn(`Auto-expiring stale job ${job.id} (no-slot attempts: ${tracking.count}, waiting: ${Math.round(waitingMs / 1000)}s)`);
          this.noSlotAttempts.delete(job.id);
          this.failJob(job.id, "Auto-expired: no model slot available after extended waiting. Please check your LLM Studio connection and try re-queuing.");
          deadLetterQueue.add(job, "Auto-expired: no model slot available").catch(err => logger.warn("DLQ persist failed", { jobId: job.id, error: getErrorMessage(err) }));
        } else {
          logger.warn(`No model slot available for job ${job.id}, attempt ${tracking.count}, will retry`);
        }
        return;
      }

      this.markJobRunning(job.id, checkout.slotId, checkout.model);

      const summary = knowledgeSharing.getSummaryForPrompt(job.prompt);
      if (summary) {
        this.eventBus.addEvent(job.projectId, job.projectName, "knowledge_shared", summary);
      }

      generationTracker.start(job.projectId, job.prompt);
      generationTracker.updatePhase(job.projectId, "Building...");

      const controller = new AbortController();
      this.activeAbortControllers.set(job.id, controller);

      try {
        await this.executionEngine.executeGeneration(job, controller.signal);
      } finally {
        this.activeAbortControllers.delete(job.id);
      }
    } catch (err) {
      const errMsg = getErrorMessage(err);
      if (errMsg === "Generation cancelled" || (err instanceof Error && err.name === "AbortError")) {
        logger.info(`Job ${job.id} was cancelled during generation`);
      } else {
        logger.error(`Failed to start job ${job.id}: ${errMsg}`);
        this.failJob(job.id, `Generation failed: ${errMsg}`);
      }
    }
  }

  private estimateTime(): number | null {
    if (this.completionTimes.length === 0) return null;
    const avg = this.completionTimes.reduce((a, b) => a + b, 0) / this.completionTimes.length;
    return Math.round(avg);
  }

  estimateWaitTime(complexityScore: number, queuePosition: number): number | null {
    if (this.completionTimes.length === 0) return null;
    const avg = this.completionTimes.reduce((a, b) => a + b, 0) / this.completionTimes.length;
    const maxConcurrent = this.getMaxConcurrentAgents();
    const complexityFactor = avg * (complexityScore / 5);
    const queueFactor = (queuePosition * avg) / maxConcurrent;
    return Math.round(complexityFactor + queueFactor);
  }

  private calculateComplexityScore(prompt: string): number {
    return calculateComplexityScore(prompt);
  }

  private selectModelAffinity(prompt: string): string | undefined {
    return selectModelAffinity(prompt);
  }

  addKnowledgeEvent(projectId: string, projectName: string, message: string): void {
    this.eventBus.addEvent(projectId, projectName, "knowledge_shared", message);
  }

  getJob(jobId: string): AgentJob | undefined {
    return this.jobs.get(jobId);
  }

  getActiveJob(projectId: string): AgentJob | undefined {
    return Array.from(this.jobs.values()).find(
      j => j.projectId === projectId && (j.status === "queued" || j.status === "running")
    );
  }

  getRunningJob(projectId: string): AgentJob | undefined {
    return this.getActiveJob(projectId);
  }

  getRunningJobs(): AgentJob[] {
    return Array.from(this.jobs.values()).filter(j => j.status === "running");
  }

  getQueuedJobs(): AgentJob[] {
    return Array.from(this.jobs.values()).filter(j => j.status === "queued");
  }

  getAllJobs(): AgentJob[] {
    return Array.from(this.jobs.values())
      .sort((a, b) => b.queuedAt - a.queuedAt);
  }

  getRecentJobs(limit: number = 20): AgentJob[] {
    return this.getAllJobs().slice(0, limit);
  }

  getEvents(sinceTimestamp?: number, projectId?: string, limit: number = 100): AgentEvent[] {
    return this.eventBus.getEvents(sinceTimestamp, projectId, limit);
  }

  getResourceInfo(): ResourceInfo {
    const poolStats = modelPoolManager.getStats();
    const cpuUsage = this.getCpuUsage();

    return {
      totalMemoryGB: Math.round(os.totalmem() / (1024 * 1024 * 1024) * 10) / 10,
      freeMemoryGB: Math.round(os.freemem() / (1024 * 1024 * 1024) * 10) / 10,
      cpuCores: os.cpus().length,
      cpuUsagePercent: cpuUsage,
      maxConcurrentAgents: this.getMaxConcurrentAgents(),
      currentConcurrentAgents: this.getRunningJobs().length,
      queuedAgents: this.getQueuedJobs().length,
      modelSlots: {
        total: poolStats.totalSlots,
        busy: poolStats.busySlots,
        available: poolStats.availableSlots,
      },
      platform: os.platform(),
      arch: os.arch(),
    };
  }

  getQueueStats(): QueueStats {
    const all = Array.from(this.jobs.values());
    const completed = all.filter(j => j.status === "completed");
    const avgTime = this.completionTimes.length > 0
      ? Math.round(this.completionTimes.reduce((a, b) => a + b, 0) / this.completionTimes.length)
      : 0;

    const oneHourAgo = Date.now() - 3600000;
    const recentCompleted = completed.filter(j => j.completedAt && j.completedAt > oneHourAgo);

    return {
      totalJobs: all.length,
      runningJobs: all.filter(j => j.status === "running").length,
      queuedJobs: all.filter(j => j.status === "queued").length,
      completedJobs: completed.length,
      failedJobs: all.filter(j => j.status === "failed").length,
      avgCompletionTimeMs: avgTime,
      throughputPerHour: recentCompleted.length,
    };
  }

  private getCpuUsage(): number {
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;
    for (const cpu of cpus) {
      totalIdle += cpu.times.idle;
      totalTick += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
    }

    if (this.lastCpuUsage) {
      const idleDiff = totalIdle - this.lastCpuUsage.idle;
      const totalDiff = totalTick - this.lastCpuUsage.total;
      this.lastCpuUsage = { idle: totalIdle, total: totalTick };
      if (totalDiff > 0) {
        return Math.round((1 - idleDiff / totalDiff) * 100);
      }
    }

    this.lastCpuUsage = { idle: totalIdle, total: totalTick };
    return 0;
  }

  pauseJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return false;
    job.status = "paused";
    job.phase = "Paused";

    if (job.slotId) {
      modelPoolManager.releaseSlot(job.slotId, job.tokensUsed, `paused:${job.projectName}`);
      job.slotId = null;
    }

    this.eventBus.addEvent(job.projectId, job.projectName, "progress", `"${job.projectName}" paused`);
    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());
    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));
    return true;
  }

  resumeJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "paused") return false;
    job.status = "queued";
    job.phase = "Resuming...";
    job.startedAt = null;
    job.model = null;

    this.eventBus.addEvent(job.projectId, job.projectName, "progress", `"${job.projectName}" resumed - re-queued`);
    this.emit("job:update", job);
    this.emit("stats:update", this.getQueueStats());
    this.emit("resource:update", this.getResourceInfo());
    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    this.processQueue();
    return true;
  }

  updatePriority(jobId: string, newPriority: number): boolean {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "queued") return false;
    job.priority = newPriority;
    this.emit("job:update", job);
    logger.info("Job priority updated", { jobId, newPriority });
    return true;
  }

  retryJob(jobId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "failed") return false;
    if (job.retryCount >= job.maxRetries) return false;

    job.retryCount++;
    job.status = "queued";
    job.error = null;
    job.progress = 0;
    job.phase = `Retry ${job.retryCount}/${job.maxRetries}`;
    job.startedAt = null;
    job.completedAt = null;
    job.slotId = null;
    job.model = null;

    const backoffMs = Math.min(QUEUE_CONFIG.retryBackoffMaxMs, QUEUE_CONFIG.retryBackoffBaseMs * Math.pow(2, job.retryCount - 1));
    this.eventBus.addEvent(job.projectId, job.projectName, "queued",
      `"${job.projectName}" retry ${job.retryCount}/${job.maxRetries} (backoff: ${backoffMs}ms)`);
    this.emit("job:update", job);
    this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));

    setTimeout(() => {
      if (job.status === "queued") {
        this.processQueue();
      }
    }, backoffMs);

    return true;
  }

  clearCompleted(): number {
    let count = 0;
    for (const [id, job] of Array.from(this.jobs.entries())) {
      if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
        this.jobs.delete(id);
        this.jobRunners.delete(id);
        count++;
      }
    }

    if (count > 0) {
      this.emit("stats:update", this.getQueueStats());
      this.emit("resource:update", this.getResourceInfo());
    }

    return count;
  }

  async persistJobToDb(job: AgentJob): Promise<void> {
    return this.persistence.persistJobToDb(job);
  }

  async restoreJobsFromDb(): Promise<number> {
    const restoredJobs = await this.persistence.restoreJobsFromDb();
    let restored = 0;

    const now = Date.now();
    for (const job of restoredJobs) {
      if (this.jobs.has(job.id)) continue;

      const ageMs = now - job.queuedAt;
      if (ageMs > ParallelAgentQueueService.RESTORE_MAX_AGE_MS) {
        logger.warn(`Skipping restoration of stale job ${job.id} for "${job.projectName}" (queued ${Math.round(ageMs / 3600000)}h ago)`);
        job.status = "failed";
        job.completedAt = now;
        job.error = "Auto-expired on restore: job was queued over 4 hours ago.";
        job.phase = "Failed";
        this.persistence.persistJobToDb(job).catch(err => logger.warn("Job persist failed", { jobId: job.id, error: getErrorMessage(err) }));
        deadLetterQueue.add(job, "Auto-expired on restore: stale job").catch(err => logger.warn("DLQ persist failed", { jobId: job.id, error: getErrorMessage(err) }));
        continue;
      }

      this.jobs.set(job.id, job);
      this.eventBus.addEvent(job.projectId, job.projectName, "queued",
        `"${job.projectName}" restored from previous session`);
      restored++;
    }

    if (restored > 0) {
      logger.info(`Restored ${restored} jobs from database`);
      this.emit("stats:update", this.getQueueStats());
      this.emit("resource:update", this.getResourceInfo());
      this.processQueue();
    }

    return restored;
  }

  async saveAllJobsToDb(): Promise<number> {
    return this.persistence.saveAllJobsToDb(this.jobs.values());
  }

  getMetrics(): {
    summary: { totalJobs: number; totalCompleted: number; totalFailed: number; successRate: number; avgCompletionTimeMs: number; totalTokens: number; totalFiles: number };
    modelUsage: Record<string, { total: number; completed: number; failed: number; avgTimeMs: number }>;
    complexityDistribution: { low: number; medium: number; high: number };
    recent: { last24h: number; hourlyThroughput: Array<{ hour: number; count: number }> };
  } {
    const allJobs = this.getAllJobs();
    const completedJobs = allJobs.filter(j => j.status === "completed");
    const failedJobs = allJobs.filter(j => j.status === "failed");

    const totalJobs = allJobs.length;
    const totalCompleted = completedJobs.length;
    const totalFailed = failedJobs.length;
    const successRate = totalJobs > 0 ? Math.round((totalCompleted / totalJobs) * 100) : 0;

    const completionTimes = completedJobs
      .filter(j => j.startedAt && j.completedAt)
      .map(j => (j.completedAt! - j.startedAt!));
    const avgCompletionTimeMs = completionTimes.length > 0
      ? Math.round(completionTimes.reduce((a, b) => a + b, 0) / completionTimes.length)
      : 0;

    const totalTokens = allJobs.reduce((sum, j) => sum + (j.tokensUsed || 0), 0);
    const totalFiles = completedJobs.reduce((sum, j) => sum + (j.generatedFiles?.length || 0), 0);

    const modelUsage: Record<string, { total: number; completed: number; failed: number; avgTimeMs: number }> = {};
    allJobs.forEach(j => {
      const model = j.model || "unknown";
      if (!modelUsage[model]) modelUsage[model] = { total: 0, completed: 0, failed: 0, avgTimeMs: 0 };
      modelUsage[model].total++;
      if (j.status === "completed") modelUsage[model].completed++;
      if (j.status === "failed") modelUsage[model].failed++;
    });
    Object.keys(modelUsage).forEach(model => {
      const modelJobs = completedJobs.filter(j => (j.model || "unknown") === model && j.startedAt && j.completedAt);
      modelUsage[model].avgTimeMs = modelJobs.length > 0
        ? Math.round(modelJobs.reduce((sum, j) => sum + (j.completedAt! - j.startedAt!), 0) / modelJobs.length)
        : 0;
    });

    const complexityBuckets = { low: 0, medium: 0, high: 0 };
    allJobs.forEach(j => {
      if (j.complexityScore <= 3) complexityBuckets.low++;
      else if (j.complexityScore <= 6) complexityBuckets.medium++;
      else complexityBuckets.high++;
    });

    const dayAgo = Date.now() - 86400000;
    const recentJobs = allJobs.filter(j => j.queuedAt > dayAgo);

    const hourlyThroughput: Array<{ hour: number; count: number }> = [];
    for (let i = 23; i >= 0; i--) {
      const hourStart = Date.now() - (i + 1) * 3600000;
      const hourEnd = Date.now() - i * 3600000;
      const count = completedJobs.filter(j => j.completedAt && j.completedAt >= hourStart && j.completedAt < hourEnd).length;
      hourlyThroughput.push({ hour: 23 - i, count });
    }

    return {
      summary: { totalJobs, totalCompleted, totalFailed, successRate, avgCompletionTimeMs, totalTokens, totalFiles },
      modelUsage,
      complexityDistribution: complexityBuckets,
      recent: { last24h: recentJobs.length, hourlyThroughput },
    };
  }

  getEstimate(prompts: string[], projectCount: number): {
    complexity: { average: number; scores: number[]; level: string };
    time: { estimatedMs: number; estimatedMinutes: number; batches: number; maxConcurrent: number };
    resources: { estimatedMemoryGB: number; availableMemoryGB: number; modelSlotsNeeded: number; modelSlotsAvailable: number; willQueue: boolean };
    queue: { currentlyQueued: number; currentlyRunning: number; estimatedWaitMs: number };
  } {
    const complexityScores = prompts.map((p: string) => calculateComplexityScore(p));
    const avgComplexity = complexityScores.length > 0
      ? complexityScores.reduce((a: number, b: number) => a + b, 0) / complexityScores.length
      : 5;

    const resources = this.getResourceInfo();
    const stats = this.getQueueStats();

    const maxConcurrent = resources.maxConcurrentAgents;
    const batches = Math.ceil(projectCount / Math.max(1, maxConcurrent));

    const historicalAvg = this.completionTimes.length > 0
      ? this.completionTimes.reduce((a, b) => a + b, 0) / this.completionTimes.length
      : null;
    const baseTimePerJobMs = historicalAvg
      ? historicalAvg * (avgComplexity / 5)
      : avgComplexity * 30000;
    const estimatedTotalTimeMs = batches * baseTimePerJobMs;

    const memoryPerAgentGB = 2;
    const estimatedMemoryGB = Math.min(projectCount, maxConcurrent) * memoryPerAgentGB;

    return {
      complexity: {
        average: Math.round(avgComplexity * 10) / 10,
        scores: complexityScores,
        level: avgComplexity <= 3 ? "Low" : avgComplexity <= 6 ? "Medium" : "High",
      },
      time: {
        estimatedMs: Math.round(estimatedTotalTimeMs),
        estimatedMinutes: Math.round(estimatedTotalTimeMs / 60000),
        batches,
        maxConcurrent,
      },
      resources: {
        estimatedMemoryGB: Math.round(estimatedMemoryGB * 10) / 10,
        availableMemoryGB: Math.round(resources.freeMemoryGB * 10) / 10,
        modelSlotsNeeded: Math.min(projectCount, maxConcurrent),
        modelSlotsAvailable: resources.modelSlots.available,
        willQueue: projectCount > maxConcurrent,
      },
      queue: {
        currentlyQueued: stats.queuedJobs,
        currentlyRunning: stats.runningJobs,
        estimatedWaitMs: Math.round(stats.queuedJobs * baseTimePerJobMs),
      },
    };
  }

  async gracefulShutdown(): Promise<void> {
    logger.info("Graceful shutdown initiated - saving agent state");

    for (const job of Array.from(this.jobs.values())) {
      if (job.status === "running") {
        job.status = "queued";
        job.phase = "Interrupted - will resume";
        job.startedAt = null;
        job.slotId = null;
        job.model = null;
        job.progress = 0;
      }
    }

    await this.saveAllJobsToDb();
    logger.info("Graceful shutdown complete - all jobs saved");
  }

  destroy(): void {
    this.draining = true;
    this.jobs.clear();
    this.activeAbortControllers.forEach(c => c.abort());
    this.activeAbortControllers.clear();
    this.noSlotAttempts.clear();
  }
}

export const parallelAgentQueue = new ParallelAgentQueueService();
export const circuitBreaker = new CircuitBreakerService();
