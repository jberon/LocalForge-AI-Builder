import { Router } from "express";
import { asyncHandler } from "../lib/async-handler";
import { z } from "zod";
import { storage } from "../storage";
import { taskPlannerService } from "../services/task-planner.service";
import { parallelAgentQueue } from "../services/parallel-agent-queue.service";
import { createSSEConnection } from "../lib/sse";
import logger from "../lib/logger";

const router = Router();

router.get("/:projectId/tasks", asyncHandler(async (req, res) => {
  const tasks = await storage.getProjectTasks(req.params.projectId);
  res.json(tasks);
}));

router.get("/:projectId/tasks/stream", asyncHandler(async (req, res) => {
  const sse = createSSEConnection(req, res, "task-planner-stream");
  taskPlannerService.addSSEConnection(req.params.projectId, sse);

  const tasks = await storage.getProjectTasks(req.params.projectId);
  const jobs = taskPlannerService.getActiveJobs().filter(j => j.projectId === req.params.projectId);
  sse.sendData({ type: "initial_state", tasks, planningJobs: jobs });
}));

router.get("/:projectId/tasks/planning/status", asyncHandler(async (req, res) => {
  const jobs = taskPlannerService.getActiveJobs().filter(j => j.projectId === req.params.projectId);
  res.json({ jobs });
}));

router.get("/:projectId/tasks/:taskId", asyncHandler(async (req, res) => {
  const task = await storage.getProjectTask(req.params.taskId);
  if (!task || task.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }
  res.json(task);
}));

const createTaskSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional(),
  status: z.enum(["draft", "planning", "planned", "building", "done", "failed"]).optional(),
  dependsOn: z.array(z.string()).optional(),
});

router.post("/:projectId/tasks", asyncHandler(async (req, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const project = await storage.getProject(req.params.projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const existingTasks = await storage.getProjectTasks(req.params.projectId);
  const maxPosition = existingTasks.reduce((max, t) => Math.max(max, t.position), 0);

  if (parsed.data.dependsOn?.length) {
    const projectTaskIds = new Set(existingTasks.map(t => t.id));
    const invalid = parsed.data.dependsOn.filter(id => !projectTaskIds.has(id));
    if (invalid.length > 0) {
      return res.status(400).json({ error: "Invalid dependency IDs", invalidIds: invalid });
    }
  }

  const task = await storage.createProjectTask({
    projectId: req.params.projectId,
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    status: parsed.data.status ?? "draft",
    position: maxPosition + 1,
    dependsOn: parsed.data.dependsOn ?? [],
  });

  logger.info("Project task created", { taskId: task.id, projectId: req.params.projectId });
  res.status(201).json(task);

  if (task.status === "draft" && req.query.autoplan !== "false") {
    taskPlannerService.requestPlanning(req.params.projectId, task.id);
  }
}));

const updateTaskSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: z.enum(["draft", "planning", "planned", "building", "done", "failed"]).optional(),
  position: z.number().optional(),
  aiInstructions: z.any().optional(),
  dependsOn: z.array(z.string()).optional(),
});

router.patch("/:projectId/tasks/:taskId", asyncHandler(async (req, res) => {
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }

  if (parsed.data.dependsOn?.length) {
    const projectTasks = await storage.getProjectTasks(req.params.projectId);
    const projectTaskIds = new Set(projectTasks.map(t => t.id));
    const invalid = parsed.data.dependsOn.filter(id => id === req.params.taskId || !projectTaskIds.has(id));
    if (invalid.length > 0) {
      return res.status(400).json({ error: "Invalid dependency IDs", invalidIds: invalid });
    }
  }

  const updated = await storage.updateProjectTask(req.params.taskId, parsed.data);
  res.json(updated);
}));

router.delete("/:projectId/tasks/:taskId", asyncHandler(async (req, res) => {
  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }

  const success = await storage.deleteProjectTask(req.params.taskId);
  if (!success) return res.status(500).json({ error: "Failed to delete task" });
  res.json({ success: true });
}));

router.post("/:projectId/tasks/:taskId/plan", asyncHandler(async (req, res) => {
  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }

  taskPlannerService.requestPlanning(req.params.projectId, req.params.taskId);
  res.json({ status: "planning", taskId: req.params.taskId });
}));

router.post("/:projectId/tasks/:taskId/start-build", asyncHandler(async (req, res) => {
  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }

  if (existing.status !== "planned") {
    return res.status(400).json({ error: "Task must be in 'planned' status to start building" });
  }

  const allTasks = await storage.getProjectTasks(req.params.projectId);

  const deps = existing.dependsOn || [];
  if (deps.length > 0) {
    const unblockedDeps = deps.filter((depId: string) => {
      const depTask = allTasks.find(t => t.id === depId);
      return !depTask || depTask.status !== "done";
    });
    if (unblockedDeps.length > 0) {
      return res.status(409).json({ error: "Task is blocked by unfinished dependencies", blockedBy: unblockedDeps });
    }
  }

  const alreadyBuilding = allTasks.find(t => t.status === "building" && t.id !== req.params.taskId);
  if (alreadyBuilding) {
    return res.status(409).json({ error: "Another task is already being built", activeTaskId: alreadyBuilding.id });
  }

  const updated = await storage.updateProjectTask(req.params.taskId, { status: "building" });

  const project = await storage.getProject(req.params.projectId);
  const projectName = project?.name || "Unknown Project";

  let buildPrompt = `Build task: ${existing.title}`;
  if (existing.description) {
    buildPrompt += `\n\nDescription: ${existing.description}`;
  }
  if (existing.aiInstructions) {
    try {
      const instructions = typeof existing.aiInstructions === "string"
        ? JSON.parse(existing.aiInstructions)
        : existing.aiInstructions;
      if (instructions.summary) {
        buildPrompt += `\n\nPlan Summary: ${instructions.summary}`;
      }
      if (instructions.approach) {
        buildPrompt += `\nApproach: ${instructions.approach}`;
      }
      if (instructions.steps?.length) {
        buildPrompt += "\n\nSteps:";
        for (const step of instructions.steps) {
          buildPrompt += `\n- ${step.description}`;
          if (step.files?.length) {
            buildPrompt += ` (files: ${step.files.join(", ")})`;
          }
        }
      }
    } catch {
      buildPrompt += `\n\nInstructions: ${String(existing.aiInstructions)}`;
    }
  }

  try {
    const job = parallelAgentQueue.enqueue(req.params.projectId, projectName, buildPrompt);
    logger.info("Task build started via agent queue", {
      taskId: req.params.taskId,
      projectId: req.params.projectId,
      jobId: job.id,
    });
    res.json({ ...updated, jobId: job.id });
  } catch (enqueueErr: unknown) {
    logger.warn("Agent queue enqueue failed, task marked as building", {
      taskId: req.params.taskId,
      error: enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr),
    });
    res.json(updated);
  }
}));

router.post("/:projectId/tasks/:taskId/complete-build", asyncHandler(async (req, res) => {
  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }

  if (existing.status !== "building") {
    return res.status(400).json({ error: "Task must be in 'building' status to complete" });
  }

  const updated = await storage.updateProjectTask(req.params.taskId, { status: "done" });
  logger.info("Task build completed", { taskId: req.params.taskId, projectId: req.params.projectId });
  res.json(updated);
}));

router.post("/:projectId/tasks/:taskId/cancel-plan", asyncHandler(async (req, res) => {
  const existing = await storage.getProjectTask(req.params.taskId);
  if (!existing || existing.projectId !== req.params.projectId) {
    return res.status(404).json({ error: "Task not found" });
  }
  const cancelled = taskPlannerService.cancelPlanning(req.params.taskId);
  res.json({ success: cancelled });
}));

router.post("/:projectId/tasks/plan-all", asyncHandler(async (req, res) => {
  taskPlannerService.planUnplannedTasks(req.params.projectId);
  res.json({ status: "triggered" });
}));

router.post("/:projectId/tasks/reorder", asyncHandler(async (req, res) => {
  const schema = z.object({
    taskIds: z.array(z.string()).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  // Only this project's tasks can be reordered.
  const projectTaskIds = new Set((await storage.getProjectTasks(req.params.projectId)).map(t => t.id));
  const foreign = parsed.data.taskIds.filter(id => !projectTaskIds.has(id));
  if (foreign.length > 0) {
    return res.status(400).json({ error: "Invalid task IDs", invalidIds: foreign });
  }
  for (let i = 0; i < parsed.data.taskIds.length; i++) {
    await storage.updateProjectTask(parsed.data.taskIds[i], { position: i });
  }

  const tasks = await storage.getProjectTasks(req.params.projectId);
  res.json(tasks);
}));

export default router;
