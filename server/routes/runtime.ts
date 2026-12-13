import { Router, Request, Response } from "express";
import { z } from "zod";
import { runtimeExecutionService, type SSEWriter } from "../services/runtime-execution.service";
import { asyncHandler } from "../lib/async-handler";
import { createSSEConnection } from "../lib/sse";
import { getErrorMessage } from "../lib/errors";

const router = Router();

function parseQueryString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

const reportErrorSchema = z.object({
  projectId: z.string(),
  message: z.string(),
  stack: z.string().optional(),
  file: z.string().optional(),
  line: z.number().optional(),
  column: z.number().optional(),
  source: z.string().optional(),
});

const reportLogSchema = z.object({
  projectId: z.string(),
  level: z.string().optional(),
  message: z.string(),
  args: z.any().optional(),
  source: z.string().optional(),
});

const autofixSchema = z.object({
  maxIterations: z.number().optional(),
});

const analyzeUiSchema = z.object({
  files: z.array(z.any()),
});

const impactSchema = z.object({
  filePath: z.string(),
});

const autoHealSchema = z.object({
  code: z.string().min(1),
  errors: z.array(z.object({
    message: z.string(),
    stack: z.string().optional(),
    line: z.number().optional(),
    type: z.string().optional(),
  })),
  settings: z.object({
    endpoint: z.string().optional(),
    model: z.string().optional(),
    temperature: z.number().optional(),
    provider: z.string().optional(),
    apiKey: z.string().optional(),
  }).optional(),
});

router.post("/errors", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = reportErrorSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const { projectId, ...data } = parsed.data;
    const error = runtimeExecutionService.reportError(projectId, data);
    res.json({ success: true, error });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/errors/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const projectId = req.params.projectId as string;
    const unhandled = parseQueryString(req.query.unhandled as string | undefined);
    const limit = parseQueryString(req.query.limit as string | undefined);
    const errors = runtimeExecutionService.getErrors(projectId, {
      unhandled: unhandled === "true",
      limit: limit ? Number(limit) : undefined,
    });
    res.json({ success: true, errors, count: errors.length });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/errors/:projectId/:errorId/handled", asyncHandler(async (_req: Request, res: Response) => {
  try {
    runtimeExecutionService.markErrorHandled(String(_req.params.projectId), String(_req.params.errorId));
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/logs", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = reportLogSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const { projectId, ...data } = parsed.data;
    const log = runtimeExecutionService.reportLog(projectId, data);
    res.json({ success: true, log });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/logs/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const projectId = req.params.projectId as string;
    const logs = runtimeExecutionService.getLogs(projectId, {
      level: parseQueryString(req.query.level as string | undefined),
      since: parseQueryString(req.query.since as string | undefined),
      limit: parseQueryString(req.query.limit as string | undefined),
    });
    res.json({ success: true, logs, count: logs.length });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/stats/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const stats = runtimeExecutionService.getSessionStats(String(req.params.projectId));
    res.json({ success: true, stats });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/session/:projectId/start", asyncHandler(async (req: Request, res: Response) => {
  try {
    const session = runtimeExecutionService.startSession(String(req.params.projectId));
    res.json({ success: true, session });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/session/:projectId/stop", asyncHandler(async (req: Request, res: Response) => {
  try {
    runtimeExecutionService.stopSession(String(req.params.projectId));
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/session/:projectId/clear", asyncHandler(async (req: Request, res: Response) => {
  try {
    runtimeExecutionService.clearSession(String(req.params.projectId));
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/autofix/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = autofixSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const result = await runtimeExecutionService.startAutofix(String(req.params.projectId), parsed.data.maxIterations);
    if (result.noErrors) {
      return res.json({ success: true, message: "No unhandled errors to fix", fixed: 0 });
    }
    res.json({
      success: true,
      sessionId: result.sessionId,
      errorsToFix: result.errorsToFix,
      message: `Started auto-fix session with ${result.errorsToFix} errors`
    });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/analyze-ui/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = analyzeUiSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const analysis = await runtimeExecutionService.analyzeUi(parsed.data.files);
    res.json({ success: true, analysis });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/dependency-graph/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const graph = await runtimeExecutionService.getDependencyGraph(String(req.params.projectId));
    res.json({ success: true, graph });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/impact/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = impactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const impact = await runtimeExecutionService.getChangeImpact(String(req.params.projectId), parsed.data.filePath);
    res.json({ success: true, impact });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/auto-heal/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const parsed = autoHealSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const sse = createSSEConnection(req, res, "auto-heal");
    const abortController = new AbortController();

    sse.onClose(() => {
      abortController.abort();
    });

    const writer: SSEWriter = {
      write(data: Record<string, any>): void { sse.sendData(data); },
      isConnected(): boolean { return sse.isConnected(); },
      signal: abortController.signal,
    };
    await runtimeExecutionService.autoHeal(String(req.params.projectId), parsed.data.code, parsed.data.errors, parsed.data.settings, writer);
    sse.close();
  } catch (error: unknown) {
    if (!res.headersSent) {
      res.status(500).json({ error: getErrorMessage(error) });
    }
  }
}));

router.post("/test-suite/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    if (!code) {
      return res.status(400).json({ error: "code is required" });
    }
    const result = runtimeExecutionService.generateTestSuite(String(req.params.projectId), code);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/test-results/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { suiteId, results } = req.body;
    if (!suiteId || !results) {
      return res.status(400).json({ error: "suiteId and results are required" });
    }
    const data = runtimeExecutionService.recordTestResults(suiteId, results);
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/analyze-complexity", asyncHandler(async (_req: Request, res: Response) => {
  try {
    const { prompt, existingCode } = _req.body;
    const result = runtimeExecutionService.analyzeComplexity(prompt, existingCode);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/detect-env/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.detectEnv(req.body.code);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/dependency-graph/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.buildDependencyGraph(String(req.params.projectId), req.body.files);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/dependency-context/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { targetFile, files, maxTokens } = req.body;
    const result = runtimeExecutionService.getDependencyContext(String(req.params.projectId), targetFile, files, maxTokens);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/project-state/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.getProjectState(String(req.params.projectId));
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/project-state/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.handleProjectStateAction(String(req.params.projectId), req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json(result.data);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/health-check/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    if (!code) {
      return res.status(400).json({ error: "code is required" });
    }
    const healthCheck = runtimeExecutionService.runHealthCheck(String(req.params.projectId), code);
    res.json(healthCheck);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/feature-manifest/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "prompt is required" });
    }
    const manifest = runtimeExecutionService.generateFeatureManifest(String(req.params.projectId), prompt);
    res.json(manifest);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/feature-manifest/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.getFeatureManifest(String(req.params.projectId));
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/feature-manifest/:projectId/mark", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    if (!code) {
      return res.status(400).json({ error: "code is required" });
    }
    const result = runtimeExecutionService.markFeaturesByCode(String(req.params.projectId), code);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/sequential-build/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { prompt, steps } = req.body;
    if (!prompt || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ error: "prompt and steps array are required" });
    }
    const pipeline = runtimeExecutionService.createBuildPipeline(String(req.params.projectId), prompt, steps);
    res.json(pipeline);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/sequential-build/:pipelineId/progress", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.getPipelineProgress(String(req.params.pipelineId));
    if (!result.exists) {
      return res.json({ exists: false, progress: null });
    }
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/sequential-build/:pipelineId/next", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.getNextPipelineStep(String(req.params.pipelineId));
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/sequential-build/:pipelineId/complete", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { stepId, code, qualityScore, healthPassed } = req.body;
    if (!stepId || !code) {
      return res.status(400).json({ error: "stepId and code are required" });
    }
    const pipeline = runtimeExecutionService.completePipelineStep(String(req.params.pipelineId), stepId, {
      code, qualityScore, healthPassed,
    });
    if (!pipeline) {
      return res.status(404).json({ error: "Pipeline or step not found" });
    }
    res.json(pipeline);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/sequential-build/:pipelineId/fail", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { stepId, error } = req.body;
    if (!stepId || !error) {
      return res.status(400).json({ error: "stepId and error are required" });
    }
    const pipeline = runtimeExecutionService.failPipelineStep(String(req.params.pipelineId), stepId, error);
    if (!pipeline) {
      return res.status(404).json({ error: "Pipeline or step not found" });
    }
    res.json(pipeline);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/context-reduce/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { targetFile, userMessage, relatedFiles, maxTokenBudget } = req.body;
    if (!targetFile || !userMessage || !Array.isArray(relatedFiles)) {
      return res.status(400).json({ error: "targetFile, userMessage, and relatedFiles array are required" });
    }
    const reduction = runtimeExecutionService.reduceContext(String(req.params.projectId), targetFile, userMessage, relatedFiles, maxTokenBudget);
    res.json(reduction);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/hooks/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const hooks = runtimeExecutionService.getHooks(String(req.params.projectId));
    res.json(hooks);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/hooks/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { event, action } = req.body;
    if (!event || !action) {
      return res.status(400).json({ error: "event and action are required" });
    }
    const hook = runtimeExecutionService.addHook(String(req.params.projectId), event, action);
    res.json(hook);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/hooks/:projectId/:hookId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const removed = runtimeExecutionService.removeHook(String(req.params.projectId), String(req.params.hookId));
    res.json({ removed });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/hooks/:projectId/toggle", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { hookId, enabled } = req.body;
    if (!hookId || typeof enabled !== "boolean") {
      return res.status(400).json({ error: "hookId and enabled (boolean) are required" });
    }
    const toggled = runtimeExecutionService.toggleHook(String(req.params.projectId), hookId, enabled);
    res.json({ toggled });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/hooks/:projectId/fire", asyncHandler(async (req: Request, res: Response) => {
  try {
    const { event, context } = req.body;
    if (!event) {
      return res.status(400).json({ error: "event is required" });
    }
    const result = await runtimeExecutionService.fireHooks(String(req.params.projectId), event, context);
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/hooks/:projectId/history", asyncHandler(async (req: Request, res: Response) => {
  try {
    const limit = parseInt(String(req.query.limit || "20"), 10);
    const history = runtimeExecutionService.getHookHistory(String(req.params.projectId), limit);
    res.json({ history });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/pipelines/:projectId", asyncHandler(async (req: Request, res: Response) => {
  try {
    const result = runtimeExecutionService.getActivePipeline(String(req.params.projectId));
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/model-stats", asyncHandler(async (_req, res) => {
  try {
    const stats = runtimeExecutionService.getModelStats();
    res.json(stats);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

export default router;
