import type { Express } from "express";
import { createServer, type Server } from "http";

import projectRoutes, { getPublishedApp } from "./routes/projects";
import { setPublishedAppPolicy } from "./lib/published-app-policy";
import fileRoutes from "./routes/files";
import versionRoutes from "./routes/versions";
import snapshotRoutes from "./routes/snapshots";
import packageRoutes from "./routes/package";
import nativeExportRoutes from "./routes/native-export";
import businessHubRoutes from "./routes/business-hub";
import llmRoutes from "./routes/llm";
import analyticsRoutes from "./routes/analytics";
import generationRoutes from "./routes/generation";
import { componentTemplateRegistryService } from "./services/component-template-registry.service";
import { codeSnippetRAGService } from "./services/code-snippet-rag.service";
import { antiPatternLibraryService } from "./services/anti-pattern-library.service";
import { errorPatternLearningService } from "./services/error-pattern-learning.service";
import { smartFallbackService } from "./services/smart-fallback.service";
import { runtimeValidationService } from "./services/runtime-validation.service";
import { multiPassGenerationService } from "./services/multi-pass-generation.service";
import { diffGenerationService } from "./services/diff-generation.service";
import dreamTeamRoutes from "./routes/dream-team";
import healthRoutes from "./routes/health";
import databaseRoutes from "./routes/database";
import optimizationRoutes from "./routes/optimization";
import localBuildRoutes from "./routes/local-build";
import e2eTestRoutes from "./routes/e2e-tests";
import intelligenceRoutes from "./routes/intelligence";
import runtimeRoutes from "./routes/runtime";
import discussionRoutes from "./routes/discussion";
import templateRoutes from "./routes/templates";
import parallelRoutes from "./routes/parallel";
import gitPublishingRoutes from "./routes/git-publishing";
import agentQueueRoutes from "./routes/agent-queue";
import budgetRoutes from "./routes/budget";
import reviewRoutes from "./routes/review";
import competitiveFeaturesRoutes from "./routes/competitive-features";
import selfEditRoutes from "./routes/self-edit";
import continuousWorkRoutes from "./routes/continuous-work";
import knowledgeBaseRoutes from "./routes/knowledge-base";
import componentMemoryRoutes from "./routes/component-memory";
import taskPlannerRoutes from "./routes/task-planner";
import deployRoutes from "./routes/deploy";
import designCanvasRoutes from "./routes/design-canvas";
import securityRoutes from "./routes/security";
import { apiRateLimiter } from "./middleware/rate-limit";
import { correlationIdMiddleware } from "./lib/correlation-id";
import { requestMetrics } from "./middleware/request-metrics";
import { registerEventSubscribers } from "./services/event-subscribers";
import { generationMetricsService } from "./services/generation-metrics.service";
import { errorLearningService } from "./services/error-learning.service";
import { unifiedAutoFixService } from "./services/unified-autofix.service";
import { eventBus } from "./lib/event-bus";
import { publicDemoMiddleware, publicDemoStatus } from "./middleware/public-demo";
import { ensureOwnerSchema } from "./lib/ensure-owner-schema";

// =============================================================================
// API Route Registry — grouped by domain
// =============================================================================
// Project Domain:    /api/projects (CRUD, files, versions, packages, budgets, generation)
// LLM Domain:        /api/llm, /api/discussion
// Analytics Domain:  /api/analytics
// Agent Domain:      /api/v1/agent-queue, /api/dream-team, /api/parallel
// Infrastructure:    /api/health, /api/database
// Intelligence:      /api/intelligence (merged with v2)
// Build:             /api/local-build, /api/e2e-tests, /api/optimization, /api/runtime
// Integration:       /api/git, /api/templates
// =============================================================================

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  registerEventSubscribers();
  await ensureOwnerSchema();
  
  app.use(requestMetrics);

  // --- Public demo (published deployment only): visitor identity, per-visitor
  // isolation, default-deny route allowlist and limits. No-op locally.
  app.use(publicDemoMiddleware());
  app.get("/api/visitor/status", (_req, res) => {
    res.json(publicDemoStatus());
  });

  // --- Infrastructure (no rate limiting for health probes) ---
  app.use("/api/health", healthRoutes);

  // --- Component Templates (must be before /api/projects to avoid /:id conflicts) ---
  app.get("/api/component-templates", apiRateLimiter, (_req, res) => {
    const templates = componentTemplateRegistryService.getTemplates();
    res.json(templates.map(t => ({
      id: t.id, name: t.name, category: t.category, description: t.description,
      tags: t.tags, complexity: t.complexity, successRate: t.successRate,
    })));
  });
  app.get("/api/component-templates/:category", apiRateLimiter, (req, res) => {
    const templates = componentTemplateRegistryService.getTemplatesByCategory(req.params.category as string);
    res.json(templates.map(t => ({
      id: t.id, name: t.name, category: t.category, description: t.description,
      tags: t.tags, complexity: t.complexity, successRate: t.successRate,
    })));
  });

  // --- Code Snippets RAG (before /api/projects to avoid /:id conflicts) ---
  app.get("/api/code-snippets", apiRateLimiter, (req, res) => {
    const query = req.query.q as string | undefined;
    if (query) {
      const snippets = codeSnippetRAGService.getRelevantSnippets(query, 5);
      res.json(snippets.map(s => ({ id: s.id, title: s.title, category: s.category, description: s.description, complexity: s.complexity, tags: s.tags })));
    } else {
      const all = codeSnippetRAGService.getAllSnippets();
      res.json(all.map(s => ({ id: s.id, title: s.title, category: s.category, description: s.description, complexity: s.complexity, tags: s.tags })));
    }
  });

  // --- Quality Intelligence ---
  app.get("/api/anti-patterns", apiRateLimiter, (req, res) => {
    const category = req.query.category as string | undefined;
    if (category) {
      res.json(antiPatternLibraryService.getAntiPatternsByCategory(category));
    } else {
      res.json(antiPatternLibraryService.getAllAntiPatterns());
    }
  });

  app.get("/api/error-profiles", apiRateLimiter, (_req, res) => {
    res.json(errorPatternLearningService.getAllProfiles());
  });

  app.get("/api/error-profiles/:modelId", apiRateLimiter, (req, res) => {
    const profile = errorPatternLearningService.getModelProfile(req.params.modelId as string);
    if (!profile) {
      res.status(404).json({ error: "No profile found for this model" });
      return;
    }
    res.json(profile);
  });

  app.get("/api/fallback/config", apiRateLimiter, (_req, res) => {
    res.json(smartFallbackService.getConfig());
  });

  app.put("/api/fallback/config", apiRateLimiter, (req, res) => {
    const { qualityThreshold, maxConsecutiveFailures, autoFallback, preferredProvider } = req.body;
    const updates: Record<string, unknown> = {};
    if (typeof qualityThreshold === "number" && qualityThreshold >= 0 && qualityThreshold <= 100) updates.qualityThreshold = qualityThreshold;
    if (typeof maxConsecutiveFailures === "number" && maxConsecutiveFailures >= 1 && maxConsecutiveFailures <= 10) updates.maxConsecutiveFailures = maxConsecutiveFailures;
    if (typeof autoFallback === "boolean") updates.autoFallback = autoFallback;
    if (preferredProvider === null || ["openai", "groq", "together"].includes(preferredProvider)) updates.preferredProvider = preferredProvider;
    smartFallbackService.updateConfig(updates);
    res.json(smartFallbackService.getConfig());
  });

  app.get("/api/fallback/metrics", apiRateLimiter, (_req, res) => {
    res.json(smartFallbackService.getMetrics());
  });

  app.post("/api/validate-runtime", apiRateLimiter, (req, res) => {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ error: "Code is required" });
      return;
    }
    res.json(runtimeValidationService.validateRuntime(code));
  });

  // --- Project Domain ---
  app.use("/api/projects", apiRateLimiter, projectRoutes);
  app.use("/api/projects", apiRateLimiter, fileRoutes);
  app.use("/api/projects", apiRateLimiter, versionRoutes);
  app.use("/api/projects", apiRateLimiter, packageRoutes);
  app.use("/api/projects", apiRateLimiter, nativeExportRoutes);
  app.use("/api/projects", apiRateLimiter, businessHubRoutes);
  app.use("/api/projects", apiRateLimiter, knowledgeBaseRoutes);
  app.use("/api/projects", apiRateLimiter, snapshotRoutes);
  app.use("/api/projects", apiRateLimiter, budgetRoutes);
  app.use("/api/projects", apiRateLimiter, reviewRoutes);
  app.use("/api/projects", apiRateLimiter, generationRoutes);
  
  // --- LLM Domain ---
  app.use("/api/llm", apiRateLimiter, llmRoutes);
  app.use("/api/discussion", apiRateLimiter, discussionRoutes);

  // --- Analytics Domain ---
  app.use("/api/analytics", apiRateLimiter, analyticsRoutes);
  
  // --- Agent Domain ---
  app.use("/api/dream-team", apiRateLimiter, dreamTeamRoutes);
  app.use("/api/parallel", apiRateLimiter, parallelRoutes);

  // V1 versioned path (preferred)
  app.use("/api/v1/agent-queue", correlationIdMiddleware, apiRateLimiter, agentQueueRoutes);

  // Backward-compatible path (deprecated, will be removed in v2)
  app.use("/api/agent-queue", (req, res, next) => {
    res.setHeader("X-API-Deprecation", "Use /api/v1/agent-queue/* instead");
    next();
  }, correlationIdMiddleware, apiRateLimiter, agentQueueRoutes);

  // --- Infrastructure ---
  app.use("/api/database", apiRateLimiter, databaseRoutes);
  
  // --- Intelligence (project-scoped routes) ---
  app.use("/api/projects", apiRateLimiter, intelligenceRoutes);

  // --- Build ---
  app.use("/api/optimization", apiRateLimiter, optimizationRoutes);
  app.use("/api/local-build", apiRateLimiter, localBuildRoutes);
  app.use("/api/e2e-tests", apiRateLimiter, e2eTestRoutes);
  app.use("/api/runtime", apiRateLimiter, runtimeRoutes);

  // --- Integration ---
  app.use("/api", apiRateLimiter, templateRoutes);
  app.use("/api/git", apiRateLimiter, gitPublishingRoutes);
  app.use("/api/deploy", apiRateLimiter, deployRoutes);
  app.use("/api/projects", apiRateLimiter, designCanvasRoutes);

  // --- Security Scanner ---
  app.use("/api/projects", apiRateLimiter, securityRoutes);

  // --- Component Memory ---
  app.use("/api/component-memory", apiRateLimiter, componentMemoryRoutes);

  // --- Competitive Features (13 new services) ---
  app.use("/api/features", apiRateLimiter, competitiveFeaturesRoutes);

  // --- Platform Self-Edit ---
  app.use("/api/self-edit", apiRateLimiter, selfEditRoutes);

  // --- Continuous Work Mode (Autopilot) ---
  app.use("/api/projects", apiRateLimiter, continuousWorkRoutes);

  // --- Task Planner ---
  app.use("/api/projects", apiRateLimiter, taskPlannerRoutes);

  // --- Generation Metrics ---
  app.get("/api/generation-metrics", apiRateLimiter, async (_req, res) => {
    const metrics = await generationMetricsService.getRecent(100);
    res.json(metrics);
  });
  app.get("/api/generation-metrics/:projectId", apiRateLimiter, async (req, res) => {
    const metrics = await generationMetricsService.getByProject(req.params.projectId as string, 50);
    res.json(metrics);
  });

  // --- Error Recovery & Learning ---
  app.get("/api/error-learning/stats", apiRateLimiter, (_req, res) => {
    res.json(errorLearningService.getStats());
  });

  app.get("/api/error-learning/fix-confidence", apiRateLimiter, (req, res) => {
    const message = req.query.message as string;
    if (!message) {
      res.json({ confidence: "unknown", fixRate: 0, hasAutoFix: false, fixType: "unknown" });
      return;
    }
    const result = errorLearningService.getConfidenceForMessage(message);
    res.json({
      confidence: result.confidence,
      fixRate: Math.round(result.fixRate * 100),
      hasAutoFix: result.hasAutoFix,
      fixType: result.fixType,
      autoFix: result.autoFix,
    });
  });

  app.get("/api/autofix/history", apiRateLimiter, async (req, res) => {
    const rawLimit = parseInt(req.query.limit as string) || 20;
    const limit = Math.max(1, Math.min(100, rawLimit));
    const projectId = req.query.projectId as string | undefined;
    const rawOffset = req.query.offset ? parseInt(req.query.offset as string) : undefined;
    const rawSince = req.query.since ? parseInt(req.query.since as string) : undefined;
    const rawUntil = req.query.until ? parseInt(req.query.until as string) : undefined;
    const offset = rawOffset != null && !isNaN(rawOffset) ? Math.max(0, rawOffset) : undefined;
    const since = rawSince != null && !isNaN(rawSince) ? Math.max(0, rawSince) : undefined;
    const until = rawUntil != null && !isNaN(rawUntil) ? Math.max(0, rawUntil) : undefined;
    const history = await unifiedAutoFixService.getFixHistory(limit, projectId, { offset, since, until });
    res.json(history);
  });

  app.get("/api/autofix/stats", apiRateLimiter, (_req, res) => {
    res.json(unifiedAutoFixService.getStats());
  });

  app.get("/api/autofix/events/:projectId", (req, res) => {
    const projectId = req.params.projectId;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write("event: connected\ndata: {}\n\n");

    const unsubscribe = eventBus.on("autofix:completed", (payload) => {
      if (payload.projectId === projectId) {
        res.write(`event: autofix_completed\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    });

    req.on("close", () => {
      unsubscribe();
    });
  });

  // --- Published Apps (served as standalone HTML) ---
  app.get("/api/published/:id", async (req, res) => {
    setPublishedAppPolicy(res);
    const published = await getPublishedApp(req.params.id);
    if (!published) {
      return res.status(404).send(`<!DOCTYPE html><html><body style="font-family:system-ui;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;background:#111;color:#fff"><div style="text-align:center"><h1>Not Published</h1><p>This app hasn't been published yet or has been unpublished.</p></div></body></html>`);
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(published.html);
  });

  return httpServer;
}
