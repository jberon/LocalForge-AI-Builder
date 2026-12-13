import { Router } from "express";
import { z } from "zod";
import { storage } from "../../storage";
import { llmSettingsSchema } from "@shared/schema";
import { generationRateLimiter } from "../../middleware/rate-limit";
import { asyncHandler } from "../../lib/async-handler";
import { createOrchestrator } from "../../services/orchestrator.service";
import type { OrchestratorEvent } from "../../services/orchestrator.service";
import { createProductionOrchestrator } from "../../services/production-orchestrator.service";
import type { ProductionEvent } from "../../services/production-orchestrator.service";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/errors";
import { createSSEConnection } from "../../lib/sse";

const dreamTeamRequestSchema = z.object({
  content: z.string().min(1, "Request is required"),
  settings: llmSettingsSchema,
});

const productionRequestSchema = z.object({
  content: z.string().min(1, "Request is required"),
  settings: llmSettingsSchema,
});

export function registerTeamRoutes(router: Router): void {
  router.post("/:id/dream-team", generationRateLimiter, asyncHandler(async (req, res) => {
    const startTime = Date.now();
    
    try {
      const parsed = dreamTeamRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
      }
      
      const { content, settings } = parsed.data;
      const projectId = String(req.params.id);
      
      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      await storage.addMessage(projectId, {
        role: "user",
        content,
      });

      const sse = createSSEConnection(req, res, "dream-team");

      const orchestrator = createOrchestrator(settings, (event: OrchestratorEvent) => {
        if (!sse.isConnected()) return;
        
        switch (event.type) {
          case "phase_change":
            sse.sendData({ type: "phase", phase: event.phase, message: event.message });
            break;
          case "thinking":
            sse.sendData({ type: "thinking", model: event.model, content: event.content });
            break;
          case "code_chunk":
            sse.sendData({ type: "chunk", content: event.content });
            break;
          case "task_start":
            sse.sendData({ type: "task_start", task: event.task });
            break;
          case "task_complete":
            sse.sendData({ type: "task_complete", task: event.task });
            break;
          case "tasks_updated":
            sse.sendData({ type: "tasks_updated", tasks: event.tasks, completedCount: event.completedCount, totalCount: event.totalCount });
            break;
          case "parallel_dag_update":
            sse.sendData({ type: "parallel_dag_update", dagState: event.dagState });
            break;
          case "search_result":
            sse.sendData({ type: "search", query: event.query, count: event.resultCount });
            break;
          case "validation":
            sse.sendData({ type: "validation", valid: event.valid, errors: event.errors });
            break;
          case "fix_attempt":
            sse.sendData({ type: "fix_attempt", attempt: event.attempt, max: event.maxAttempts });
            break;
          case "generation_retry":
            sse.sendData({
              type: "generation_retry",
              attempt: event.attempt,
              maxRetries: event.maxRetries,
              failureType: event.failureType,
              adjustment: event.adjustment,
              temperatureChange: event.temperatureChange,
              modelChange: event.modelChange,
            });
            break;
          case "status":
            sse.sendData({ type: "status", message: event.message });
            break;
          case "preflight_check":
            sse.sendData(event);
            break;
          case "complete":
            break;
          case "error":
            sse.sendData({ type: "error", message: event.message });
            break;
        }
      }, projectId);

      sse.onClose(() => {
        orchestrator?.abort();
      });

      const result = await orchestrator.run(content, project.generatedCode || undefined);

      if (result.success && result.code) {
        let finalCode = result.code;
        const updatePayload: Record<string, unknown> = {};

        const { parseMultiFileCode, hasMultiFileMarkers, findEntryFile } = await import("../../services/orchestrator/multi-file-parser");
        let parsedFiles: Array<{ path: string; content: string }> = [];
        const isMultiFile = hasMultiFileMarkers(finalCode);

        if (isMultiFile) {
          parsedFiles = parseMultiFileCode(finalCode);
          if (parsedFiles.length > 0) {
            updatePayload.generatedFiles = parsedFiles.map(f => ({
              path: f.path,
              content: f.content,
              filename: f.path.split("/").pop() || f.path,
            }));
            const entry = findEntryFile(parsedFiles);
            if (entry) {
              const entryFile = parsedFiles.find(f => f.path === entry);
              if (entryFile) updatePayload.generatedCode = entryFile.content;
            }
            sse.sendData({ type: "multi_file_update", filesUpdated: parsedFiles.length, files: parsedFiles.map(f => f.path) });
          }
        }

        if (!updatePayload.generatedCode) {
          updatePayload.generatedCode = finalCode;
        }
        updatePayload.generationMetrics = {
          startTime,
          endTime: Date.now(),
          durationMs: Date.now() - startTime,
          promptLength: content.length,
          responseLength: finalCode.length,
          status: "success",
          retryCount: result.retryCount || 0,
        };

        await storage.updateProject(projectId, updatePayload);

        await storage.addMessage(projectId, {
          role: "assistant",
          content: `**AI Dream Team completed!**\n\n${result.summary}\n\nCheck the preview to see your app in action!`,
        });
      } else {
        await storage.addMessage(projectId, {
          role: "assistant",
          content: `Dream Team encountered an issue: ${result.summary}. Please try again or simplify your request.`,
        });
      }

      const finalProject = await storage.getProject(projectId);
      sse.sendData({ type: "done", project: finalProject, success: result.success });
      sse.close();
      
    } catch (error: unknown) {
      logger.error("Dream Team error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      res.write(`data: ${JSON.stringify({ type: "error", error: getErrorMessage(error) })}\n\n`);
      res.end();
    }
  }));

  router.post("/:id/production", generationRateLimiter, asyncHandler(async (req, res) => {
    const startTime = Date.now();
    
    try {
      const parsed = productionRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
      }
      
      const { content, settings } = parsed.data;
      const projectId = String(req.params.id);
      
      const project = await storage.getProject(projectId);
      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      await storage.addMessage(projectId, {
        role: "user",
        content: `[Production Mode] ${content}`,
      });

      const sse = createSSEConnection(req, res, "production");

      let orchestrator: ReturnType<typeof createProductionOrchestrator> | null = null;
      
      sse.onClose(() => {
        orchestrator?.abort();
      });

      orchestrator = createProductionOrchestrator(settings, (event: ProductionEvent) => {
        if (!sse.isConnected()) return;
        
        switch (event.type) {
          case "phase_change":
            sse.sendData({ type: "phase", phase: event.phase, message: event.message });
            break;
          case "thinking":
            sse.sendData({ type: "thinking", model: event.model, content: event.content });
            break;
          case "file_start":
            sse.sendData({ type: "file_start", file: event.file, purpose: event.purpose });
            break;
          case "file_complete":
            sse.sendData({ type: "file_complete", file: event.file, size: event.size });
            break;
          case "file_chunk":
            sse.sendData({ type: "file_chunk", file: event.file, content: event.content });
            break;
          case "test_result":
            sse.sendData({ type: "test_result", file: event.file, passed: event.passed, error: event.error });
            break;
          case "quality_issue":
            sse.sendData({ type: "quality_issue", issue: event.issue });
            break;
          case "quality_score":
            sse.sendData({ type: "quality_score", score: event.score, passed: event.passed });
            break;
          case "search_result":
            sse.sendData({ type: "search", query: event.query, count: event.resultCount });
            break;
          case "fix_attempt":
            sse.sendData({ type: "fix_attempt", attempt: event.attempt, max: event.maxAttempts, reason: event.reason });
            break;
          case "generation_retry":
            sse.sendData({
              type: "generation_retry",
              attempt: event.attempt,
              maxRetries: event.maxRetries,
              failureType: event.failureType,
              adjustment: event.adjustment,
              temperatureChange: event.temperatureChange,
              modelChange: event.modelChange,
            });
            break;
          case "complete":
            break;
          case "error":
            sse.sendData({ type: "error", message: event.message });
            break;
        }
      });

      const result = await orchestrator.run(content);

      if (result.success && result.files.length > 0) {
        const generatedFiles = result.files.map(f => ({
          path: f.path,
          content: f.content,
          language: f.path.endsWith('.tsx') ? 'typescript' : f.path.endsWith('.ts') ? 'typescript' : f.path.endsWith('.md') ? 'markdown' : 'text',
        }));

        await storage.updateProject(projectId, {
          generatedFiles,
          generationMetrics: {
            startTime,
            endTime: Date.now(),
            durationMs: Date.now() - startTime,
            promptLength: content.length,
            responseLength: result.files.reduce((acc, f) => acc + f.content.length, 0),
            status: "success",
            retryCount: 0,
          },
        });

        await storage.addMessage(projectId, {
          role: "assistant",
          content: `**Production Build Complete!**\n\n${result.summary}\n\n**Quality Score:** ${result.qualityScore}/100\n\n**Files Generated:** ${result.files.length}\n- ${result.files.map(f => f.path).join('\n- ')}\n\nCheck the Files tab to view and download your project!`,
        });
      } else {
        await storage.addMessage(projectId, {
          role: "assistant",
          content: `Production build encountered an issue: ${result.summary}. Please try again.`,
        });
      }

      const finalProject = await storage.getProject(projectId);
      sse.sendData({ 
        type: "done", 
        project: finalProject, 
        success: result.success,
        files: result.files,
        qualityScore: result.qualityScore
      });
      sse.close();
      
    } catch (error: unknown) {
      logger.error("Production mode error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      res.write(`data: ${JSON.stringify({ type: "error", error: getErrorMessage(error) })}\n\n`);
      res.end();
    }
  }));
}
