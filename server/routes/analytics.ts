import { Router } from "express";
import { storage } from "../storage";
import { analyticsStorage } from "../analytics-storage";
import { getActiveLLMClient, getCloudSettings, LLM_DEFAULTS } from "../llm-client";
import { llmSettingsSchema, analyticsEventTypes } from "@shared/schema";
import type { AnalyticsEventType } from "@shared/schema";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { logger } from "../lib/logger";
import { LLM } from "../lib/constants";
import { safeParseJSON } from "../services/orchestrator/json-parser";
import { llmAnalyticsInsightsSchema } from "../lib/llm-response-schemas";
import { ANALYTICS_SYSTEM, ANALYTICS_QUERY_SYSTEM, ANALYTICS_INSIGHTS_TEMPLATE, ANALYTICS_QUERY_TEMPLATE } from "../prompts/analytics";

const router = Router();

const trackEventSchema = z.object({
  type: z.enum(analyticsEventTypes),
  projectId: z.string().optional(),
  data: z.record(z.string(), z.any()).optional(),
});

router.post("/events", asyncHandler(async (req, res) => {
  const parsed = trackEventSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid event data", details: parsed.error.issues });
  }
  
  const event = await analyticsStorage.trackEvent(
    parsed.data.type,
    parsed.data.projectId,
    parsed.data.data
  );
  res.json(event);
}));

router.get("/events", asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit as string) || 100;
  const type = req.query.type as AnalyticsEventType | undefined;
  
  const events = await analyticsStorage.getEvents(limit, type);
  res.json(events);
}));

const feedbackRequestSchema = z.object({
  projectId: z.string(),
  rating: z.enum(["positive", "negative"]),
  comment: z.string().optional(),
  prompt: z.string(),
  generatedCode: z.string().optional(),
  templateUsed: z.string().optional(),
});

router.post("/feedback", asyncHandler(async (req, res) => {
  const parsed = feedbackRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid feedback data", details: parsed.error.issues });
  }
  
  const feedback = await analyticsStorage.submitFeedback(parsed.data);
  
  await analyticsStorage.trackEvent("feedback_submitted", parsed.data.projectId, {
    rating: parsed.data.rating,
    hasComment: !!parsed.data.comment,
  });
  
  res.json(feedback);
}));

router.get("/feedback", asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit as string) || 100;
  const feedbacks = await analyticsStorage.getFeedbacks(limit);
  res.json(feedbacks);
}));

router.get("/overview", asyncHandler(async (req, res) => {
  const overview = await analyticsStorage.getOverview();
  res.json(overview);
}));

router.get("/insights", asyncHandler(async (req, res) => {
  const insights = await analyticsStorage.getActiveInsights();
  res.json(insights);
}));

const generateInsightsSchema = z.object({
  settings: llmSettingsSchema,
});

router.post("/generate-insights", asyncHandler(async (req, res) => {
  const parsed = generateInsightsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { settings } = parsed.data;
  
  const overview = await analyticsStorage.getOverview();
  const recentFeedbacks = await analyticsStorage.getFeedbacks(50);
  const positivePrompts = await analyticsStorage.getPositiveFeedbacks();
  
  const { client: openai, isCloud } = getActiveLLMClient({
    endpoint: settings.endpoint || LLM.DEFAULT_ENDPOINT,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.builder,
  });

  const analysisPrompt = ANALYTICS_INSIGHTS_TEMPLATE({
    totalGenerations: overview.totalGenerations,
    successRate: overview.successRate.toFixed(1),
    avgGenTime: (overview.averageGenerationTime / 1000).toFixed(1),
    positiveFeedback: overview.feedbackStats.positive,
    negativeFeedback: overview.feedbackStats.negative,
    templateUsage: JSON.stringify(overview.templateUsage),
    recentTrends: overview.recentTrends.map(t => `${t.date}: ${t.generations} generations, ${t.successes} successes`).join('\n'),
    positivePrompts: positivePrompts.slice(0, 5).map(f => `- "${f.prompt.substring(0, 100)}..."`).join('\n'),
    negativeFeedbackSamples: recentFeedbacks.filter(f => f.rating === 'negative').slice(0, 5).map(f => `- "${f.comment || 'No comment'}"`).join('\n'),
  });

  const response = await openai.chat.completions.create({
    model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: ANALYTICS_SYSTEM },
      { role: "user", content: analysisPrompt },
    ],
    temperature: 0.5,
    max_tokens: 2000,
  });

  const content = response.choices[0]?.message?.content?.trim() || "[]";
  
  const parseResult = safeParseJSON(content, llmAnalyticsInsightsSchema);
  const parsedInsights = parseResult.success ? parseResult.data : [];
  if (!parseResult.success) {
    logger.error("Failed to parse insights JSON", { error: parseResult.error });
  }

  const savedInsights = [];
  for (const insight of parsedInsights) {
    if (insight.title && insight.description) {
      const saved = await analyticsStorage.saveInsight({
        type: insight.type as "pattern" | "recommendation" | "trend" | "warning",
        title: insight.title,
        description: insight.description,
        actionable: insight.actionable ?? true,
        priority: insight.priority as "low" | "medium" | "high",
        data: { source: "llm_analysis" },
        generatedAt: Date.now(),
        expiresAt: Date.now() + (7 * 24 * 60 * 60 * 1000),
      });
      savedInsights.push(saved);
    }
  }

  res.json({ 
    generated: savedInsights.length,
    insights: savedInsights 
  });
}));

const analyticsQuerySchema = z.object({
  query: z.string().min(1),
  settings: llmSettingsSchema,
});

router.post("/query", asyncHandler(async (req, res) => {
  const parsed = analyticsQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { query, settings } = parsed.data;
  
  const overview = await analyticsStorage.getOverview();
  
  const { client: openai, isCloud } = getActiveLLMClient({
    endpoint: settings.endpoint || LLM.DEFAULT_ENDPOINT,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.planner,
  });

  const queryPrompt = ANALYTICS_QUERY_TEMPLATE({
    totalGenerations: overview.totalGenerations,
    successRate: overview.successRate.toFixed(1),
    successfulGenerations: overview.successfulGenerations,
    failedGenerations: overview.failedGenerations,
    avgGenTime: (overview.averageGenerationTime / 1000).toFixed(1),
    templateUsage: JSON.stringify(overview.templateUsage),
    recentTrends: overview.recentTrends.map(t => `${t.date}: ${t.generations} generations, ${t.successes} successful`).join('\n'),
    query,
  });

  const response = await openai.chat.completions.create({
    model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: ANALYTICS_QUERY_SYSTEM },
      { role: "user", content: queryPrompt },
    ],
    temperature: 0.3,
    max_tokens: 500,
  });

  const answer = response.choices[0]?.message?.content?.trim() || "I couldn't analyze that question. Try asking about success rates, templates, or trends.";
  
  res.json({ 
    answer,
    data: overview,
    visualization: "number"
  });
}));

router.get("/code-inventory", asyncHandler(async (req, res) => {
  // Parse query parameters
  let limit = parseInt(req.query.limit as string) || 20;
  limit = Math.min(Math.max(limit, 1), 50); // Clamp between 1 and 50
  
  // Get summaries first to identify projects with code
  const allSummaries = await storage.getProjectSummaries();
  
  const recentProjectsWithCode = allSummaries
    .filter(s => s.hasCode)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit);
  
  const detectLanguage = (filename: string): string => {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const extMap: Record<string, string> = {
      'js': 'JavaScript', 'jsx': 'React JSX', 'ts': 'TypeScript', 'tsx': 'React TSX',
      'html': 'HTML', 'css': 'CSS', 'scss': 'SCSS', 'json': 'JSON', 'md': 'Markdown',
      'py': 'Python', 'sql': 'SQL', 'sh': 'Shell', 'yml': 'YAML', 'yaml': 'YAML',
      'env': 'Environment', 'dockerfile': 'Docker',
    };
    return extMap[ext] || 'Other';
  };

  const countLines = (content: string): number => content.split('\n').length;

  // Load only the full projects that have code
  const projectsToAnalyze = await Promise.all(
    recentProjectsWithCode.map(summary => storage.getProject(summary.id))
  );

  const projectInventory = projectsToAnalyze
    .filter((project) => project !== undefined)
    .map(project => {
      const files: Array<{ path: string; language: string; lines: number; size: number }> = [];
      let totalLines = 0;
      let totalSize = 0;
      const languageCounts: Record<string, number> = {};

      if (project!.generatedFiles && Array.isArray(project!.generatedFiles)) {
        for (const file of project!.generatedFiles as Array<{ path: string; content: string }>) {
          const language = detectLanguage(file.path);
          const lines = countLines(file.content);
          const size = file.content.length;
          
          files.push({ path: file.path, language, lines, size });
          totalLines += lines;
          totalSize += size;
          languageCounts[language] = (languageCounts[language] || 0) + lines;
        }
      }

      if (project!.generatedCode && project!.generatedCode.length > 0) {
        const lines = countLines(project!.generatedCode);
        const size = project!.generatedCode.length;
        files.push({ path: 'app.jsx', language: 'React JSX', lines, size });
        totalLines += lines;
        totalSize += size;
        languageCounts['React JSX'] = (languageCounts['React JSX'] || 0) + lines;
      }

      return {
        id: project!.id,
        name: project!.name,
        description: project!.description,
        files,
        totalFiles: files.length,
        totalLines,
        totalSize,
        languageCounts,
        createdAt: project!.createdAt,
        updatedAt: project!.updatedAt,
        hasCode: totalLines > 0,
        prompt: project!.lastPrompt || project!.messages?.[0]?.content?.substring(0, 200),
      };
    });

  const totalProjects = projectInventory.length;
  const projectsWithCode = projectInventory.filter(p => p.hasCode).length;
  const totalFiles = projectInventory.reduce((sum, p) => sum + p.totalFiles, 0);
  const totalLines = projectInventory.reduce((sum, p) => sum + p.totalLines, 0);
  const totalSize = projectInventory.reduce((sum, p) => sum + p.totalSize, 0);
  
  const languageBreakdown: Record<string, { lines: number; files: number; projects: number }> = {};
  for (const project of projectInventory) {
    for (const [lang, lines] of Object.entries(project.languageCounts)) {
      if (!languageBreakdown[lang]) {
        languageBreakdown[lang] = { lines: 0, files: 0, projects: 0 };
      }
      languageBreakdown[lang].lines += lines;
      languageBreakdown[lang].files += project.files.filter(f => f.language === lang).length;
      languageBreakdown[lang].projects += 1;
    }
  }

  res.json({
    summary: {
      totalProjects,
      projectsWithCode,
      totalFiles,
      totalLines,
      totalSize,
      averageLinesPerProject: projectsWithCode > 0 ? Math.round(totalLines / projectsWithCode) : 0,
    },
    languageBreakdown,
    projects: projectInventory.sort((a, b) => b.updatedAt - a.updatedAt),
  });
}));

router.get("/export-manifest", asyncHandler(async (req, res) => {
  const summaries = await storage.getProjectSummaries();
  
  const projects = summaries.map(summary => ({
    id: summary.id,
    name: summary.name,
    description: summary.description,
    prompt: undefined as string | undefined,
    hasFullStack: summary.fileCount > 0,
    hasSingleFile: summary.hasCode && summary.fileCount === 0,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
  }));

  const manifest = {
    exportedAt: new Date().toISOString(),
    version: process.env.APP_VERSION || process.env.npm_package_version || "1.0.0",
    generator: "LocalForge",
    totalProjects: summaries.length,
    projects,
  };

  res.json(manifest);
}));

router.get("/successful-prompts", asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit as string) || 10;
  const positiveFeedbacks = await analyticsStorage.getPositiveFeedbacks();
  
  const successfulPrompts = positiveFeedbacks
    .slice(0, limit)
    .map(f => ({
      prompt: f.prompt,
      template: f.templateUsed,
      timestamp: f.timestamp,
    }));
  
  res.json(successfulPrompts);
}));

export default router;
