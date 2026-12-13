import { Router, Request, Response } from "express";
import { z } from "zod";
import { e2eTestRunnerService, type E2ETestCase, type E2ETestFixContext } from "../services/e2e-test-runner.service";
import { e2eTestGeneratorService } from "../services/e2e-test-generator.service";
import { localProjectBuilder } from "../services/local-project-builder.service";
import { eventBus } from "../lib/event-bus";
import { storage } from "../storage";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import { logger } from "../lib/logger";
import type { GeneratedFile } from "@shared/schema";

const router = Router();

const generateTestsSchema = z.object({
  customDescription: z.string().optional(),
});

const runTestsSchema = z.object({
  autoGenerate: z.boolean().optional().default(true),
  maxFixIterations: z.number().optional().default(3),
});

router.post("/:projectId/generate", asyncHandler(async (req: Request, res: Response) => {
  try {
    const projectId = String(req.params.projectId);
    const parsed = generateTestsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = (project.generatedFiles || []).map((f: GeneratedFile) => ({
      path: f.path,
      content: f.content,
    }));

    let testCases: E2ETestCase[];

    if (parsed.data.customDescription) {
      testCases = [e2eTestGeneratorService.generateCustomTest(parsed.data.customDescription)];
    } else {
      testCases = e2eTestGeneratorService.generateTests(files, project.name);
    }

    res.json({
      success: true,
      projectId,
      testCases,
      count: testCases.length,
    });
  } catch (error: unknown) {
    logger.error("E2E test generation failed", { projectId: req.params.projectId }, error instanceof Error ? error : new Error(getErrorMessage(error)));
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:projectId/run", asyncHandler(async (req: Request, res: Response) => {
  try {
    const projectId = String(req.params.projectId);
    const parsed = runTestsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const buildStatus = localProjectBuilder.getStatus(projectId);
    if (!buildStatus || buildStatus.status !== "running") {
      return res.status(400).json({
        error: "Dev server not running",
        message: "Start a local build first before running E2E tests",
      });
    }

    const url = `http://localhost:${buildStatus.port}`;

    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = (project.generatedFiles || []).map((f: GeneratedFile) => ({
      path: f.path,
      content: f.content,
    }));

    const testCases = e2eTestGeneratorService.generateTests(files, project.name);

    if (testCases.length === 0) {
      return res.status(400).json({ error: "No test cases could be generated" });
    }

    eventBus.emit("e2e:started", {
      projectId,
      suiteId: `e2e_${Date.now()}`,
      testCount: testCases.length,
    });

    const result = await e2eTestRunnerService.runTests(projectId, url, testCases);

    eventBus.emit("e2e:completed", {
      projectId,
      suiteId: result.suiteId,
      passed: result.passed,
      failed: result.failed,
      duration: result.duration,
      iteration: result.iteration,
    });

    res.json({
      success: true,
      result,
    });
  } catch (error: unknown) {
    logger.error("E2E test run failed", { projectId: req.params.projectId }, error instanceof Error ? error : new Error(getErrorMessage(error)));

    eventBus.emit("e2e:failed", {
      projectId: String(req.params.projectId),
      suiteId: "unknown",
      error: getErrorMessage(error),
    });

    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:projectId/run-with-fix", asyncHandler(async (req: Request, res: Response) => {
  try {
    const projectId = String(req.params.projectId);
    const parsed = runTestsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const buildStatus = localProjectBuilder.getStatus(projectId);
    if (!buildStatus || buildStatus.status !== "running") {
      return res.status(400).json({
        error: "Dev server not running",
        message: "Start a local build first",
      });
    }

    const url = `http://localhost:${buildStatus.port}`;
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = (project.generatedFiles || []).map((f: GeneratedFile) => ({
      path: f.path,
      content: f.content,
    }));

    const testCases = e2eTestGeneratorService.generateTests(files, project.name);

    if (testCases.length === 0) {
      return res.status(400).json({ error: "No test cases could be generated" });
    }

    const maxIterations = parsed.data.maxFixIterations || 3;

    eventBus.emit("e2e:started", {
      projectId,
      suiteId: `e2e_fix_${Date.now()}`,
      testCount: testCases.length,
    });

    const fixFn = async (context: E2ETestFixContext): Promise<Array<{ path: string; content: string }> | null> => {
      try {
        const failureSummary = e2eTestRunnerService.formatFailedTestsForLLM(context.failedTests);
        if (!failureSummary) return null;

        logger.info("E2E autofix: formatting failures for LLM", {
          projectId,
          iteration: context.iteration,
          failedCount: context.failedTests.length,
        });

        eventBus.emit("autofix:e2e", {
          projectId,
          iteration: context.iteration,
          failureSummary,
        });

        return context.projectFiles;
      } catch (err) {
        logger.warn("E2E autofix function failed", { projectId, error: getErrorMessage(err) });
        return null;
      }
    };

    const { finalResult, iterations, fixed } = await e2eTestRunnerService.runTestFixLoop(
      projectId,
      url,
      testCases,
      files,
      fixFn,
      maxIterations
    );

    eventBus.emit("e2e:completed", {
      projectId,
      suiteId: finalResult.suiteId,
      passed: finalResult.passed,
      failed: finalResult.failed,
      duration: finalResult.duration,
      iteration: finalResult.iteration,
    });

    res.json({
      success: true,
      finalResult,
      iterations: iterations.length,
      fixed,
      allResults: iterations,
    });
  } catch (error: unknown) {
    logger.error("E2E test-fix run failed", { projectId: req.params.projectId }, error instanceof Error ? error : new Error(getErrorMessage(error)));
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:projectId/results", asyncHandler(async (req: Request, res: Response) => {
  const projectId = String(req.params.projectId);
  const session = e2eTestRunnerService.getSession(`session_${projectId}`);

  res.json({
    projectId,
    session: session || null,
  });
}));

export default router;
