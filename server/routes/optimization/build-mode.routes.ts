import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/errors";
import { buildModeService, type BuildMode } from "../../services/build-mode.service";
import { smartModelRoutingService } from "../../services/smart-model-routing.service";

const buildModeValues = ["quick-fix", "build", "deep-build"] as const;

const setModeSchema = z.object({
  mode: z.enum(buildModeValues),
  projectId: z.string().optional(),
  reason: z.string().optional(),
});

const detectModeSchema = z.object({
  prompt: z.string(),
  complexityScore: z.number().min(0).max(10).optional(),
});

const settingsSchema = z.object({}).passthrough();

export function registerBuildModeRoutes(router: Router): void {
  router.get("/build-mode", asyncHandler((req, res) => {
    const projectId = req.query.projectId as string | undefined;
    const config = buildModeService.getConfig(projectId);
    res.json(config);
  }));

  router.get("/build-mode/profiles", asyncHandler((_req, res) => {
    const profiles = buildModeService.getAllProfiles();
    res.json(profiles);
  }));

  router.put("/build-mode", asyncHandler((req, res) => {
    const parsed = setModeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const { mode, projectId, reason } = parsed.data;
    buildModeService.setMode(mode, projectId, reason);
    res.json({ success: true, mode });
  }));

  router.post("/build-mode/detect", asyncHandler((req, res) => {
    const parsed = detectModeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const { prompt, complexityScore } = parsed.data;
    let score = complexityScore;
    if (score === undefined) {
      try {
        const routing = smartModelRoutingService.routeTask(prompt, undefined, "local-model");
        score = routing.complexityScore;
      } catch (err) {
        logger.warn("[build-mode] Smart routing failed during auto-detect (non-blocking)", { error: getErrorMessage(err) });
      }
    }
    const mode = buildModeService.autoDetectMode(prompt, score);
    res.json({ suggestedMode: mode, complexityScore: score });
  }));

  router.get("/build-mode/prompt-modifiers", asyncHandler((req, res) => {
    const projectId = req.query.projectId as string | undefined;
    const modifiers = buildModeService.getPromptModifiers(projectId);
    res.json(modifiers);
  }));

  router.get("/build-mode/fast-settings", asyncHandler((_req, res) => {
    const settings = buildModeService.getFastSettings();
    res.json(settings);
  }));

  router.put("/build-mode/fast-settings", asyncHandler((req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    buildModeService.setFastSettings(parsed.data);
    res.json({ success: true });
  }));

  router.get("/build-mode/full-settings", asyncHandler((_req, res) => {
    const settings = buildModeService.getFullSettings();
    res.json(settings);
  }));

  router.put("/build-mode/full-settings", asyncHandler((req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    buildModeService.setFullSettings(parsed.data);
    res.json({ success: true });
  }));

  router.get("/build-mode/stats", asyncHandler((_req, res) => {
    const stats = buildModeService.getStats();
    res.json(stats);
  }));
}
