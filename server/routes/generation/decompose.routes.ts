import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler";
import { storage } from "../../storage";
import { promptDecompositionPipelineService } from "../../services/prompt-decomposition-pipeline.service";
import logger from "../../lib/logger";
import { beginScopedBuild, cancelScopedBuild, executeScopedStep, getScopedBuild, retryScopedBuild, ScopedBuildError } from "../../services/scoped-build.service";
import { verifyScopedCandidate, promoteScopedCandidate, recoverScopedBuild, repairScopedCandidate, cancelScopedVerification, interruptStaleVerification } from "../../services/scoped-verification.service";

const decomposeRequestSchema = z.object({
  prompt: z.string().min(1, "Prompt is required"),
});

const executeStepSchema = z.object({
  stepIndex: z.number().int().min(0),
});

const planStore = new Map<string, { projectId: string; plan: any }>();

export function registerDecomposeRoutes(router: Router): void {
  const fail = (res: import("express").Response, error: unknown) =>
    res.status(error instanceof ScopedBuildError ? error.status : 500)
      .json({ error: error instanceof Error ? error.message : "Scoped build failed" });
  router.post("/:id/scoped-build/:runId/verify", asyncHandler(async (req, res) => {
    try { return res.json(await verifyScopedCandidate(String(req.params.id), String(req.params.runId))); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/verify/cancel", asyncHandler(async (req, res) => {
    // Only a run that belongs to this project may be cancelled.
    const project = await storage.getProject(String(req.params.id));
    if (!project || project.plan?.scopedBuild?.id !== String(req.params.runId)) {
      return res.status(404).json({ error: "Build not found" });
    }
    return res.json({ cancelled: cancelScopedVerification(String(req.params.runId)) });
  }));
  router.post("/:id/scoped-build/:runId/promote", asyncHandler(async (req, res) => {
    const parsed = z.object({ candidateDigest: z.string().length(64) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Exact checked candidate digest is required" });
    try { return res.json(await promoteScopedCandidate(String(req.params.id), String(req.params.runId), parsed.data.candidateDigest)); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/recover", asyncHandler(async (req, res) => {
    const parsed = z.object({ expectedWorkingDigest: z.string().length(64) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Current working revision digest is required" });
    try { return res.json(await recoverScopedBuild(String(req.params.id), String(req.params.runId), parsed.data.expectedWorkingDigest)); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/repair", asyncHandler(async (req, res) => {
    const parsed = z.object({ stepId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Choose a step to repair" });
    try { return res.json(await repairScopedCandidate(String(req.params.id), String(req.params.runId), parsed.data.stepId)); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build", asyncHandler(async (req, res) => {
    const parsed = z.object({
      starterId: z.enum(["internal-records", "project-tracker", "workflow-dashboard"]).optional(),
      starterEntryPath: z.string().optional(),
      endpoint: z.string().min(1), model: z.string().min(1),
      maxContextTokens: z.number().int().min(2048).max(32768),
      mappings: z.array(z.object({
        stepId: z.string(), file: z.string(), criteria: z.array(z.string()),
      })).optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Choose a local model, budget and optional starter" });
    try { return res.json(await beginScopedBuild(String(req.params.id), parsed.data)); }
    catch (error) { return fail(res, error); }
  }));
  router.get("/:id/scoped-build", asyncHandler(async (req, res) => {
    try {
      await interruptStaleVerification(String(req.params.id));
      return res.json({ run: await getScopedBuild(String(req.params.id)) });
    }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/step", asyncHandler(async (req, res) => {
    try { return res.json(await executeScopedStep(String(req.params.id), String(req.params.runId))); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/cancel", asyncHandler(async (req, res) => {
    try { return res.json(await cancelScopedBuild(String(req.params.id), String(req.params.runId))); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/scoped-build/:runId/retry", asyncHandler(async (req, res) => {
    try { return res.json(await retryScopedBuild(String(req.params.id), String(req.params.runId))); }
    catch (error) { return fail(res, error); }
  }));
  router.post("/:id/decompose", asyncHandler(async (req, res) => {
    const projectId = String(req.params.id);
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found", projectId });
    }

    const parsed = decomposeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const { prompt } = parsed.data;
    const result = promptDecompositionPipelineService.decomposePrompt(prompt);

    planStore.set(projectId, { projectId, plan: result.plan });

    logger.info("Decomposition plan created", {
      projectId,
      planId: result.plan.id,
      complexity: result.plan.complexity,
      stepCount: result.plan.steps.length,
    });

    return res.json(result);
  }));

  router.get("/:id/decomposition", asyncHandler(async (req, res) => {
    const projectId = String(req.params.id);
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found", projectId });
    }

    const stored = planStore.get(projectId);
    if (!stored) {
      return res.json({ plan: null });
    }

    return res.json({ plan: stored.plan });
  }));

  router.post("/:id/decompose/execute-step", asyncHandler(async (req, res) => {
    const projectId = String(req.params.id);
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found", projectId });
    }

    const parsed = executeStepSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const { stepIndex } = parsed.data;
    const stored = planStore.get(projectId);
    if (!stored || !stored.plan) {
      return res.status(404).json({ error: "No decomposition plan found for this project" });
    }

    const plan = stored.plan;
    if (stepIndex < 0 || stepIndex >= plan.steps.length) {
      return res.status(400).json({ error: "Invalid step index", maxIndex: plan.steps.length - 1 });
    }

    const step = plan.steps[stepIndex];

    const previousCode = plan.steps
      .filter((_: any, i: number) => i < stepIndex)
      .filter((s: any) => s.status === "completed" && s.generatedCode)
      .map((s: any) => s.generatedCode)
      .join("\n\n");

    const stepPrompt = promptDecompositionPipelineService.buildStepPrompt(step, previousCode, plan.originalPrompt);

    step.status = "in_progress";
    plan.currentStepIndex = stepIndex;

    logger.info("Executing decomposition step", {
      projectId,
      planId: plan.id,
      stepIndex,
      phase: step.phase,
      title: step.title,
    });

    return res.json({
      stepIndex,
      step,
      prompt: stepPrompt,
      validationCriteria: step.validationCriteria,
    });
  }));
}
