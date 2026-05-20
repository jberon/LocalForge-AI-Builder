import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler";
import { llmSettingsSchema } from "@shared/schema";
import { chatRequestSchema, syncPerformanceProfileFromSettings } from "./shared";
import { chatRateLimit } from "../../middleware/rate-limiter";
import { chatGenerationService, SSEWriter, pendingPatchStore } from "../../services/chat-generation.service";
import { componentMemoryService } from "../../services/component-memory.service";
import { snapshotService } from "../../services/snapshot.service";
import { storage } from "../../storage";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/errors";
import { createSSEConnection } from "../../lib/sse";
import { eventBus } from "../../lib/event-bus";
import { generationTracker } from "../../services/generation-tracker.service";

const refineRequestSchema = z.object({
  refinement: z.string().min(1),
  settings: llmSettingsSchema,
});

export function registerChatRoutes(router: Router): void {
  router.post("/:id/chat", chatRateLimit, asyncHandler(async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid chat request", details: parsed.error.errors });
    }

    const { content, settings, buildMode } = parsed.data;
    syncPerformanceProfileFromSettings(settings);
    const projectId = String(req.params.id);

    const sse = createSSEConnection(req, res, "chat");
    const abortController = new AbortController();

    sse.onClose(() => {
      abortController.abort();
    });

    const writer: SSEWriter = {
      write(data: Record<string, any>): void { sse.sendData(data); },
      isConnected(): boolean { return sse.isConnected(); },
      signal: abortController.signal,
    };

    try {
      await chatGenerationService.handleChat(projectId, content, settings, writer, buildMode);
    } catch (error: unknown) {
      logger.error("Chat error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      writer.write({ type: "error", error: getErrorMessage(error) });
      generationTracker.complete(projectId);
      eventBus.emit("generation:failed", { projectId, error: getErrorMessage(error) });
    }

    sse.close();
  }));

  router.post("/:id/refine", chatRateLimit, asyncHandler(async (req, res) => {
    const parsed = refineRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
    }

    const { refinement, settings } = parsed.data;
    syncPerformanceProfileFromSettings(settings);
    const projectId = String(req.params.id);

    const sse = createSSEConnection(req, res, "refine");
    const abortController = new AbortController();

    sse.onClose(() => {
      abortController.abort();
    });

    const writer: SSEWriter = {
      write(data: Record<string, any>): void { sse.sendData(data); },
      isConnected(): boolean { return sse.isConnected(); },
      signal: abortController.signal,
    };

    try {
      await chatGenerationService.handleRefine(projectId, refinement, settings, writer);
    } catch (error: unknown) {
      logger.error("Refinement error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      writer.write({ type: "error", error: getErrorMessage(error) });
      generationTracker.complete(projectId);
      eventBus.emit("generation:failed", { projectId, error: getErrorMessage(error) });
    }

    sse.close();
  }));

  router.post("/:id/patch/accept", asyncHandler(async (req, res) => {
    const projectId = String(req.params.id);
    const pending = pendingPatchStore.get(projectId);

    if (!pending) {
      return res.status(404).json({ error: "No pending patch for this project" });
    }

    const project = await storage.getProject(projectId);
    if (!project) {
      pendingPatchStore.delete(projectId);
      return res.status(404).json({ error: "Project not found" });
    }

    let patchedCode = pending.originalCode;
    const patchedFiles = pending.files ? [...pending.files] : [];

    for (const change of pending.changes) {
      if (pending.files) {
        const idx = patchedFiles.findIndex(f => f.path === change.path);
        if (idx >= 0) {
          patchedFiles[idx] = { ...patchedFiles[idx], content: change.patchedCode };
        }
      }
      const filename = change.path.replace(/\\/g, "/").split("/").pop() || "";
      if (!pending.files || /^(App|main|index)\.(tsx?|jsx?)$/.test(filename)) {
        patchedCode = change.patchedCode;
      }
    }

    const updatePayload: Record<string, unknown> = { generatedCode: patchedCode };
    if (patchedFiles.length > 0) {
      updatePayload.generatedFiles = patchedFiles.map(f => ({
        path: f.path,
        content: f.content,
        filename: f.path.split("/").pop() || f.path,
      }));
    }
    await storage.updateProject(projectId, updatePayload);
    await storage.addMessage(projectId, {
      role: "assistant",
      content: `Applied ${pending.changes.length} targeted change(s).`,
    });

    pendingPatchStore.delete(projectId);
    logger.info("[targeted-patch] Patch accepted", { projectId, changeCount: pending.changes.length });

    const patchLabel = `Patch applied: ${pending.changes.map(c => c.path).join(", ")}`;
    snapshotService.captureSnapshot(projectId, "patch", patchLabel).catch((err) => {
      logger.warn("[snapshot] Patch snapshot capture failed (non-blocking)", { message: getErrorMessage(err) });
    });

    try {
      const affectedPaths = new Set(pending.changes.map(c => c.path));
      const allFiles = patchedFiles.length > 0
        ? patchedFiles
        : [{ path: "App.tsx", content: patchedCode }];

      for (const file of allFiles) {
        if (file.path) {
          const outcome: "kept" | "modified" = affectedPaths.has(file.path) ? "modified" : "kept";
          componentMemoryService.recordProjectOutcome(projectId, file.path, outcome).catch((err) => {
            logger.warn("[component-memory] recordProjectOutcome failed (non-blocking)", { projectId, path: file.path, error: getErrorMessage(err) });
          });
        }
      }
    } catch (outcomeErr) {
      logger.warn("[component-memory] Outcome recording failed (non-blocking)", { message: getErrorMessage(outcomeErr) });
    }

    const updatedProject = await storage.getProject(projectId);
    res.json({ success: true, project: updatedProject });
  }));

  router.post("/:id/patch/reject", asyncHandler(async (req, res) => {
    const projectId = String(req.params.id);
    const had = pendingPatchStore.delete(projectId);

    if (had) {
      await storage.addMessage(projectId, {
        role: "assistant",
        content: "Targeted patch was rejected. No changes were applied.",
      });
      logger.info("[targeted-patch] Patch rejected", { projectId });
    }

    res.json({ success: true });
  }));
}
