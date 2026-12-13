import { Router } from "express";
import { asyncHandler } from "../lib/async-handler";
import { parallelAgentQueue, circuitBreaker, calculateComplexityScore } from "../services/parallel-agent-queue.service";
import { sql } from "drizzle-orm";
import { knowledgeSharing } from "../services/knowledge-sharing.service";
import { z } from "zod";
import logger from "../lib/logger";
import { idempotencyService } from "../services/agent-queue/idempotency";
import { RateLimiter, rateLimitMiddleware } from "../lib/rate-limiter";
import { agentQueueJobsRateLimit, agentQueueBatchRateLimit } from "../middleware/rate-limiter";
import { deadLetterQueue } from "../services/agent-queue/dead-letter-queue";
import { webhookService } from "../services/agent-queue/webhook-service";
import { getErrorMessage } from "../lib/errors";
import { createSSEConnection } from "../lib/sse";

const router = Router();

const writeRateLimiter = new RateLimiter(30, 5);
const writeRateLimit = rateLimitMiddleware(writeRateLimiter);

router.get("/stream", asyncHandler(async (req, res) => {
  const sse = createSSEConnection(req, res, "agent-queue-stream");
  sse.sendData({ type: "connected" });

  let lastResourceData: { freeMemoryGB: number; cpuUsagePercent: number } | null = null;
  let lastResourceBroadcast = 0;
  const resourceChanged = (newData: { freeMemoryGB: number; cpuUsagePercent: number }) => {
    if (!lastResourceData) return true;
    const memDelta = Math.abs(newData.freeMemoryGB - lastResourceData.freeMemoryGB);
    const cpuDelta = Math.abs(newData.cpuUsagePercent - lastResourceData.cpuUsagePercent);
    return memDelta > 0.5 || cpuDelta > 5;
  };

  const jobUpdateTimestamps = new Map<string, number[]>();
  const shouldSendJobUpdate = (jobId: string): boolean => {
    const now = Date.now();
    const timestamps = jobUpdateTimestamps.get(jobId) || [];
    const recentUpdates = timestamps.filter(t => now - t < 1000);
    recentUpdates.push(now);
    jobUpdateTimestamps.set(jobId, recentUpdates);
    return recentUpdates.length <= 10;
  };

  try {
    const jobs = parallelAgentQueue.getAllJobs();
    const stats = parallelAgentQueue.getQueueStats();
    const resources = parallelAgentQueue.getResourceInfo();
    const events = parallelAgentQueue.getEvents(undefined, undefined, 50);
    sse.sendData({ type: "initial:state", data: { jobs, stats, resources, events } });
  } catch (err) { logger.warn("Failed to send initial SSE state", { error: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err) }); }

  const onJobUpdate = (job: any) => {
    if (shouldSendJobUpdate(job.id)) {
      sse.sendData({ type: "job:update", data: job });
    }
  };
  const onResourceUpdate = (resources: any) => {
    sse.sendData({ type: "resource:update", data: resources });
  };
  const onNewEvent = (event: any) => {
    sse.sendData({ type: "event:new", data: event });
  };
  const onStatsUpdate = (stats: any) => {
    sse.sendData({ type: "stats:update", data: stats });
  };

  parallelAgentQueue.on("job:update", onJobUpdate);
  parallelAgentQueue.on("resource:update", onResourceUpdate);
  parallelAgentQueue.on("event:new", onNewEvent);
  parallelAgentQueue.on("stats:update", onStatsUpdate);

  const resourceInterval = setInterval(() => {
    try {
      const now = Date.now();
      const resources = parallelAgentQueue.getResourceInfo();
      const elapsed = now - lastResourceBroadcast;
      if (elapsed >= 3000 || resourceChanged(resources)) {
        sse.sendData({ type: "resource:update", data: resources });
        lastResourceData = resources;
        lastResourceBroadcast = now;
      }
    } catch (err) { logger.warn("Failed to broadcast resource update", { error: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err) }); }
  }, 5000);

  sse.onClose(() => {
    parallelAgentQueue.off("job:update", onJobUpdate);
    parallelAgentQueue.off("resource:update", onResourceUpdate);
    parallelAgentQueue.off("event:new", onNewEvent);
    parallelAgentQueue.off("stats:update", onStatsUpdate);
    clearInterval(resourceInterval);
  });
}));

router.get("/models", asyncHandler(async (_req, res) => {
  const resources = parallelAgentQueue.getResourceInfo();
  const models = [
    { id: "auto", name: "Auto-select (Recommended)", description: "Let the system choose the best model based on performance history" },
    { id: "planner", name: "Planner Model", description: "Best for planning and architecture tasks" },
    { id: "builder", name: "Builder Model", description: "Best for code generation tasks" },
    { id: "reviewer", name: "Reviewer Model", description: "Best for code review and testing tasks" },
  ];
  res.json({ models, resources });
}));

router.get("/knowledge/insights", asyncHandler(async (_req, res) => {
  const allEntries = knowledgeSharing.getAllEntries();

  const categories = new Map<string, number>();
  const projects = new Map<string, number>();
  for (const entry of allEntries) {
    categories.set(entry.category, (categories.get(entry.category) || 0) + 1);
    projects.set(entry.projectName, (projects.get(entry.projectName) || 0) + 1);
  }

  res.json({
    totalEntries: allEntries.length,
    byCategory: Object.fromEntries(categories),
    byProject: Object.fromEntries(projects),
    recentEntries: allEntries.slice(-10).reverse().map(e => ({
      id: e.id,
      projectName: e.projectName,
      category: e.category,
      patterns: e.patterns.slice(0, 3),
      useCount: e.useCount,
      createdAt: e.createdAt,
    })),
  });
}));

router.get("/knowledge/:projectId", asyncHandler(async (req, res) => {
  const projectId = String(req.params.projectId);
  try {
    if (knowledgeSharing) {
      const knowledge = knowledgeSharing.findRelevant(projectId);
      res.json({ insights: knowledge || [] });
    } else {
      res.json({ insights: [] });
    }
  } catch (err) {
    logger.warn("Failed to retrieve knowledge insights", { error: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err), projectId });
    res.json({ insights: [] });
  }
}));

const jobsQuerySchema = z.object({
  limit: z.coerce.number().min(1).max(100).optional().default(30),
});

router.get("/jobs", asyncHandler(async (req, res) => {
  const parsed = jobsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query params", details: parsed.error.issues });
  }
  res.json(parallelAgentQueue.getRecentJobs(parsed.data.limit));
}));

router.get("/jobs/running", asyncHandler(async (_req, res) => {
  res.json(parallelAgentQueue.getRunningJobs());
}));

router.get("/jobs/queued", asyncHandler(async (_req, res) => {
  res.json(parallelAgentQueue.getQueuedJobs());
}));

router.get("/jobs/:id", asyncHandler(async (req, res) => {
  const job = parallelAgentQueue.getJob(String(req.params.id));
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
}));

const enqueueSchema = z.object({
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  prompt: z.string().min(1),
  priority: z.number().min(1).max(10).optional(),
  preferredModel: z.string().optional(),
  idempotencyKey: z.string().optional(),
  successCriteria: z.array(z.string()).optional(),
});

router.post("/enqueue", writeRateLimit, agentQueueJobsRateLimit, asyncHandler(async (req, res) => {
  const parsed = enqueueSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  if (parsed.data.idempotencyKey) {
    const existingJobId = idempotencyService.check(parsed.data.idempotencyKey);
    if (existingJobId) {
      const existingJob = parallelAgentQueue.getJob(existingJobId);
      if (existingJob) {
        return res.status(200).json(existingJob);
      }
    }
  }

  try {
    const job = parallelAgentQueue.enqueue(
      parsed.data.projectId,
      parsed.data.projectName,
      parsed.data.prompt,
      parsed.data.priority
    );

    if (parsed.data.successCriteria) {
      (job as unknown as Record<string, unknown>).successCriteria = parsed.data.successCriteria;
    }

    if (parsed.data.idempotencyKey) {
      idempotencyService.record(parsed.data.idempotencyKey, job.id);
    }

    logger.info("Job enqueued", { correlationId: req.correlationId, jobId: job.id, projectId: parsed.data.projectId });
    res.json(job);
  } catch (err) {
    logger.warn("Enqueue failed", { correlationId: req.correlationId, error: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err) });
    res.status(409).json({ error: err instanceof Error ? getErrorMessage(err) : "Enqueue failed" });
  }
}));

const batchEnqueueSchema = z.object({
  items: z.array(z.object({
    projectId: z.string().min(1),
    projectName: z.string().min(1),
    prompt: z.string().min(1),
  })).min(1).max(10),
});

router.post("/enqueue/batch", writeRateLimit, agentQueueBatchRateLimit, asyncHandler(async (req, res) => {
  const parsed = batchEnqueueSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  const result = parallelAgentQueue.enqueueBatch(parsed.data.items);
  logger.info("Batch enqueue completed", { correlationId: req.correlationId, enqueued: result.jobs.length, skipped: result.skipped.length });
  res.json({
    enqueued: result.jobs.length,
    skipped: result.skipped.length,
    jobs: result.jobs,
    skippedDetails: result.skipped,
  });
}));

router.post("/jobs/:id/pause", asyncHandler(async (req, res) => {
  const success = parallelAgentQueue.pauseJob(String(req.params.id));
  if (!success) return res.status(404).json({ error: "Job not found or not running" });
  res.json({ success: true });
}));

router.post("/jobs/:id/resume", asyncHandler(async (req, res) => {
  const success = parallelAgentQueue.resumeJob(String(req.params.id));
  if (!success) return res.status(404).json({ error: "Job not found or not paused" });
  res.json({ success: true });
}));

router.post("/jobs/:id/retry", asyncHandler(async (req, res) => {
  const success = parallelAgentQueue.retryJob(String(req.params.id));
  if (!success) return res.status(404).json({ error: "Job not found, not failed, or max retries reached" });
  res.json({ success: true });
}));

router.post("/jobs/:id/cancel", asyncHandler(async (req, res) => {
  const jobId = String(req.params.id);
  const success = parallelAgentQueue.cancel(jobId);
  if (!success) return res.status(404).json({ error: "Job not found or already completed" });
  logger.info("Job cancelled", { correlationId: req.correlationId, jobId });
  res.json({ success: true });
}));

router.post("/projects/:projectId/cancel", asyncHandler(async (req, res) => {
  const success = parallelAgentQueue.cancelByProject(String(req.params.projectId));
  if (!success) return res.status(404).json({ error: "No active job for this project" });
  res.json({ success: true });
}));

router.get("/resources", asyncHandler(async (_req, res) => {
  res.json(parallelAgentQueue.getResourceInfo());
}));

router.get("/stats", asyncHandler(async (_req, res) => {
  res.json(parallelAgentQueue.getQueueStats());
}));

const eventsQuerySchema = z.object({
  since: z.coerce.number().optional(),
  projectId: z.string().optional(),
  limit: z.coerce.number().min(1).max(1000).optional().default(100),
});

router.get("/events", asyncHandler(async (req, res) => {
  const parsed = eventsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query params", details: parsed.error.issues });
  }
  res.json(parallelAgentQueue.getEvents(parsed.data.since, parsed.data.projectId, parsed.data.limit));
}));

const configSchema = z.object({
  maxConcurrent: z.number().min(1).max(10),
});

router.post("/config", asyncHandler(async (req, res) => {
  const parsed = configSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid config", details: parsed.error.issues });
  }
  parallelAgentQueue.setMaxConcurrent(parsed.data.maxConcurrent);
  res.json({ success: true, maxConcurrent: parsed.data.maxConcurrent });
}));

router.post("/clear-completed", asyncHandler(async (_req, res) => {
  const count = parallelAgentQueue.clearCompleted();
  res.json({ cleared: count });
}));

router.get("/circuit-breaker", asyncHandler(async (_req, res) => {
  res.json({ breakers: circuitBreaker.getStatus() });
}));

router.post("/circuit-breaker/:modelId/reset", asyncHandler(async (req, res) => {
  circuitBreaker.reset(String(req.params.modelId));
  res.json({ success: true });
}));

router.post("/restore", asyncHandler(async (_req, res) => {
  const restored = await parallelAgentQueue.restoreJobsFromDb();
  res.json({ restored });
}));

router.post("/save", asyncHandler(async (_req, res) => {
  const saved = await parallelAgentQueue.saveAllJobsToDb();
  res.json({ saved });
}));

const reorderSchema = z.object({
  newPriority: z.number().min(1).max(10),
});

router.post("/jobs/:id/reorder", asyncHandler(async (req, res) => {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  const job = parallelAgentQueue.getJob(String(req.params.id));
  if (!job) return res.status(404).json({ error: "Job not found" });
  if (job.status !== "queued") return res.status(400).json({ error: "Only queued jobs can be reordered" });
  parallelAgentQueue.updatePriority(String(req.params.id), parsed.data.newPriority);
  res.json({ success: true, newPriority: parsed.data.newPriority });
}));

router.get("/history/search", asyncHandler(async (req, res) => {
  const queryStr = String(req.query.q || "");
  const status = String(req.query.status || "all");
  const limit = Math.min(parseInt(String(req.query.limit || "50"), 10), 100);

  let allJobs = parallelAgentQueue.getAllJobs();

  if (queryStr) {
    const q = queryStr.toLowerCase();
    allJobs = allJobs.filter(j =>
      j.projectName.toLowerCase().includes(q) ||
      j.prompt.toLowerCase().includes(q) ||
      (j.model && j.model.toLowerCase().includes(q))
    );
  }

  if (status !== "all") {
    allJobs = allJobs.filter(j => j.status === status);
  }

  allJobs.sort((a, b) => b.queuedAt - a.queuedAt);

  res.json({
    results: allJobs.slice(0, limit),
    total: allJobs.length,
    query: queryStr,
    statusFilter: status,
  });
}));

router.get("/history/:projectId", asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const allJobs = parallelAgentQueue.getAllJobs();
  const projectJobs = allJobs
    .filter(j => j.projectId === projectId && (j.status === "completed" || j.status === "failed" || j.status === "cancelled"))
    .sort((a, b) => (b.completedAt || b.queuedAt) - (a.completedAt || a.queuedAt));
  res.json(projectJobs);
}));

const rerunSchema = z.object({
  promptOverride: z.string().min(1).optional(),
});

router.post("/rerun/:jobId", writeRateLimit, asyncHandler(async (req, res) => {
  const parsed = rerunSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  const { jobId } = req.params;
  const originalJob = parallelAgentQueue.getAllJobs().find(j => j.id === jobId);
  if (!originalJob) {
    return res.status(404).json({ error: "Job not found" });
  }
  const result = parallelAgentQueue.enqueue(
    originalJob.projectId,
    originalJob.projectName,
    parsed.data.promptOverride || originalJob.prompt,
  );
  res.json(result);
}));

router.get("/performance", asyncHandler(async (_req, res) => {
  try {
    const { performanceModelRouting } = await import("../services/performance-model-routing.service");
    const stats = performanceModelRouting.getAllStats();
    res.json(stats);
  } catch (err) {
    res.json({ models: [], message: "Performance tracking not available" });
  }
}));

const estimateSchema = z.object({
  prompts: z.array(z.string()).optional().default([]),
  projectCount: z.number().min(1).max(100).optional().default(1),
});

router.post("/estimate", asyncHandler(async (req, res) => {
  const parsed = estimateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  res.json(parallelAgentQueue.getEstimate(parsed.data.prompts, parsed.data.projectCount));
}));

router.get("/metrics", asyncHandler(async (_req, res) => {
  res.json(parallelAgentQueue.getMetrics());
}));

const refactorSchema = z.object({
  projectIds: z.array(z.string().min(1)).min(1).max(20),
  prompt: z.string().min(1),
  label: z.string().optional(),
});

router.post("/refactor", writeRateLimit, asyncHandler(async (req, res) => {
  const parsed = refactorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  const { projectIds, prompt, label } = parsed.data;

  const { storage } = await import("../storage");
  const results: Array<{ projectId: string; jobId: string; status: string }> = [];
  const errors: Array<{ projectId: string; error: string }> = [];

  for (const projectId of projectIds) {
    try {
      let projectName = projectId;
      try {
        const project = await storage.getProject(projectId);
        if (project) projectName = project.name;
      } catch (err) { logger.warn("Failed to fetch project name for refactor", { error: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err), projectId }); }

      const job = parallelAgentQueue.enqueue(
        projectId,
        projectName,
        `[Cross-Project Refactoring${label ? `: ${label}` : ""}]\n\n${prompt}`,
      );
      results.push({ projectId, jobId: job.id, status: "queued" });
    } catch (err: unknown) {
      errors.push({ projectId, error: getErrorMessage(err) || getErrorMessage(err) });
    }
  }

  logger.info("Refactor batch completed", { correlationId: req.correlationId, total: projectIds.length, queued: results.length, failed: errors.length });
  res.json({
    total: projectIds.length,
    queued: results.length,
    failed: errors.length,
    results,
    errors,
  });
}));

router.get("/dead-letter", asyncHandler(async (_req, res) => {
  res.json(await deadLetterQueue.getAll());
}));

router.post("/dead-letter/:jobId/retry", asyncHandler(async (req, res) => {
  const jobId = String(req.params.jobId);
  const entry = await deadLetterQueue.getEntry(jobId);
  if (!entry) {
    return res.status(404).json({ error: "Job not found in dead letter queue" });
  }
  await deadLetterQueue.remove(jobId);
  try {
    const job = parallelAgentQueue.enqueue(
      entry.job.projectId,
      entry.job.projectName,
      entry.job.prompt,
    );
    res.json(job);
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? getErrorMessage(err) : "Re-enqueue failed" });
  }
}));

router.delete("/dead-letter/:jobId", asyncHandler(async (req, res) => {
  const removed = await deadLetterQueue.remove(String(req.params.jobId));
  if (!removed) return res.status(404).json({ error: "Job not found in dead letter queue" });
  res.json({ success: true });
}));

const webhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.enum(["completed", "failed", "cancelled"])).min(1),
  projectId: z.string().optional(),
});

router.get("/webhooks", asyncHandler(async (_req, res) => {
  res.json(webhookService.getAll());
}));

router.post("/webhooks", asyncHandler(async (req, res) => {
  const parsed = webhookSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }
  const registration = webhookService.register(parsed.data.url, parsed.data.events, parsed.data.projectId);
  res.json(registration);
}));

router.delete("/webhooks/:id", asyncHandler(async (req, res) => {
  const removed = webhookService.unregister(String(req.params.id));
  if (!removed) return res.status(404).json({ error: "Webhook not found" });
  res.json({ success: true });
}));

router.get("/health", asyncHandler(async (_req, res) => {
  const checks: Record<string, { status: string; details?: unknown }> = {};
  let overallHealthy = true;

  try {
    const { db } = await import("../db");
    if (db) {
      await db.execute(sql`SELECT 1`);
      checks.database = { status: "healthy" };
    } else {
      checks.database = { status: "degraded", details: "Database not initialized" };
      overallHealthy = false;
    }
  } catch (err) {
    checks.database = { status: "unhealthy", details: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err) };
    overallHealthy = false;
  }

  try {
    const { getActiveLLMClient } = await import("../llm-client");
    const { provider, isCloud } = getActiveLLMClient();
    checks.llm = { status: "healthy", details: { provider, isCloud } };
  } catch (err) {
    checks.llm = { status: "unavailable", details: err instanceof Error ? getErrorMessage(err) : "No LLM configured" };
  }

  try {
    const { modelPoolManager } = await import("../services/model-pool-manager.service");
    const poolStats = modelPoolManager.getStats();
    checks.modelPool = {
      status: poolStats.totalSlots > 0 ? "healthy" : "idle",
      details: {
        totalSlots: poolStats.totalSlots,
        busySlots: poolStats.busySlots,
        availableSlots: poolStats.availableSlots,
      },
    };
  } catch (err) {
    checks.modelPool = { status: "unavailable", details: err instanceof Error ? getErrorMessage(err) : getErrorMessage(err) };
  }

  const stats = parallelAgentQueue.getQueueStats();
  const resources = parallelAgentQueue.getResourceInfo();

  res.status(overallHealthy ? 200 : 503).json({
    status: overallHealthy ? "healthy" : "degraded",
    uptime: process.uptime(),
    timestamp: Date.now(),
    checks,
    queue: {
      running: stats.runningJobs,
      queued: stats.queuedJobs,
      total: stats.totalJobs,
    },
    resources: {
      memoryUsedGB: +(resources.totalMemoryGB - resources.freeMemoryGB).toFixed(1),
      memoryTotalGB: resources.totalMemoryGB,
      cpuUsagePercent: resources.cpuUsagePercent,
      modelSlotsAvailable: resources.modelSlots.available,
    },
  });
}));

router.post("/feedback", asyncHandler(async (req, res) => {
  const schema = z.object({
    jobId: z.string().min(1),
    projectId: z.string().min(1),
    rating: z.enum(["positive", "negative"]),
    comment: z.string().optional(),
    modelUsed: z.string().optional(),
    templateUsed: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  const { feedbackService } = await import("../services/agent-queue/feedback-service");
  const entry = await feedbackService.submit(parsed.data.jobId, parsed.data.projectId, parsed.data.rating, parsed.data.comment);
  const { feedbackLoopService } = await import("../services/feedback-manager.service");
  feedbackLoopService.processFeedback({
    jobId: parsed.data.jobId,
    rating: parsed.data.rating,
    modelUsed: parsed.data.modelUsed,
    templateUsed: parsed.data.templateUsed,
  }).catch((err) => {
    logger.warn("[feedback] processFeedback failed (non-blocking)", { jobId: parsed.data.jobId, error: getErrorMessage(err) });
  });
  res.json(entry);
}));

router.get("/feedback/stats", asyncHandler(async (_req, res) => {
  const { feedbackService } = await import("../services/agent-queue/feedback-service");
  res.json(await feedbackService.getStats());
}));

router.get("/feedback/:jobId", asyncHandler(async (req, res) => {
  const { feedbackService } = await import("../services/agent-queue/feedback-service");
  const entry = await feedbackService.getForJob(String(req.params.jobId));
  res.json(entry || null);
}));

router.get("/feedback-weights", asyncHandler(async (_req, res) => {
  const { feedbackLoopService } = await import("../services/feedback-manager.service");
  const details = feedbackLoopService.getWeightDetails();
  const weights = await feedbackLoopService.getAdjustedWeights();
  res.json({
    weights,
    details: details.templateWeights,
    modelDetails: details.modelWeights,
    lastSyncedAt: details.lastSyncedAt,
    cacheTtlMs: details.cacheTtlMs,
  });
}));

router.get("/costs", asyncHandler(async (_req, res) => {
  const { costTracker } = await import("../services/agent-queue/cost-tracker");
  res.json(await costTracker.getSummary());
}));

router.get("/costs/:jobId", asyncHandler(async (req, res) => {
  const { costTracker } = await import("../services/agent-queue/cost-tracker");
  const entry = await costTracker.getForJob(String(req.params.jobId));
  res.json(entry || null);
}));

router.get("/specializations", asyncHandler(async (_req, res) => {
  const { AGENT_SPECIALIZATIONS } = await import("../services/agent-queue/agent-specialization");
  res.json(Object.values(AGENT_SPECIALIZATIONS));
}));

router.post("/suggest-templates", asyncHandler(async (req, res) => {
  const schema = z.object({ prompt: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });

  const { detectRole, AGENT_SPECIALIZATIONS } = await import("../services/agent-queue/agent-specialization");
  const role = detectRole(parsed.data.prompt);
  const spec = AGENT_SPECIALIZATIONS[role];

  const templates = [
    { id: "builder", name: "Code Builder", description: "Generate production-ready code", match: role === "builder" },
    { id: "tester", name: "Test Generator", description: "Create test suites", match: role === "tester" },
    { id: "refactorer", name: "Code Refactorer", description: "Improve existing code", match: role === "refactorer" },
    { id: "reviewer", name: "Code Reviewer", description: "Review for issues", match: role === "reviewer" },
  ];

  res.json({
    detectedRole: role,
    suggestedSpecialization: spec,
    templates: templates.sort((a, b) => (b.match ? 1 : 0) - (a.match ? 1 : 0)),
  });
}));

router.get("/privacy-stats", asyncHandler(async (_req, res) => {
  const { costTracker } = await import("../services/agent-queue/cost-tracker");
  const costSummary = await costTracker.getSummary();

  const allJobs = parallelAgentQueue.getAllJobs();
  const localModels = allJobs.filter(j => j.model && (j.model.includes("local") || j.model.includes("lmstudio")));
  const cloudModels = allJobs.filter(j => j.model && !j.model.includes("local") && !j.model.includes("lmstudio"));

  res.json({
    summary: {
      totalJobs: allJobs.length,
      localJobs: localModels.length,
      cloudJobs: cloudModels.length,
      localPercentage: allJobs.length > 0 ? Math.round((localModels.length / allJobs.length) * 100) : 0,
    },
    cost: {
      totalUsd: costSummary.totalCostUsd,
      savedByLocal: costSummary.localJobs > 0
        ? Math.round(costSummary.localJobs * 0.01 * 100) / 100
        : 0,
    },
    privacy: {
      dataStaysLocal: localModels.length > 0,
      cloudProvidersUsed: Array.from(new Set(cloudModels.map(j => j.model || "unknown"))),
    },
  });
}));

router.get("/dead-letter-queue", asyncHandler(async (_req, res) => {
  res.json({
    entries: await deadLetterQueue.getAll(),
    count: await deadLetterQueue.size(),
  });
}));

router.post("/dead-letter-queue/:id/retry", asyncHandler(async (req, res) => {
  const entry = await deadLetterQueue.getEntry(String(req.params.id));
  if (!entry) return res.status(404).json({ error: "Entry not found" });

  const removed = await deadLetterQueue.remove(String(req.params.id));
  if (removed) {
    try {
      const result = parallelAgentQueue.enqueue(
        entry.job.projectId,
        entry.job.projectName,
        entry.job.prompt,
        entry.job.priority,
      );
      res.json({ retried: true, newJobId: result.id });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? getErrorMessage(err) : "Re-enqueue failed" });
    }
  } else {
    res.status(400).json({ error: "Failed to remove from dead letter queue" });
  }
}));

export default router;
