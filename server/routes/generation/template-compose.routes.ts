import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler";
import { storage } from "../../storage";
import { logger } from "../../lib/logger";
import { componentTemplateRegistryService } from "../../services/component-template-registry.service";

const composeRequestSchema = z.object({
  templateIds: z.array(z.string()).min(1, "At least one template ID is required"),
  projectName: z.string().min(1, "Project name is required"),
  customizations: z.record(z.string(), z.string()).optional(),
});

const suggestRequestSchema = z.object({
  prompt: z.string().min(1, "Prompt is required"),
  maxSuggestions: z.number().int().min(1).max(20).optional(),
});

export function registerTemplateComposeRoutes(router: Router): void {
  router.get("/templates", asyncHandler(async (_req, res) => {
    const templates = componentTemplateRegistryService.getTemplates();
    const summaries = templates.map(t => ({
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      tags: t.tags,
      complexity: t.complexity,
      successRate: t.successRate,
    }));
    return res.json(summaries);
  }));

  router.get("/templates/:category", asyncHandler(async (req, res) => {
    const category = String(req.params.category);
    const templates = componentTemplateRegistryService.getTemplatesByCategory(category);
    const summaries = templates.map(t => ({
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description,
      tags: t.tags,
      complexity: t.complexity,
      successRate: t.successRate,
    }));
    return res.json(summaries);
  }));

  router.post("/:id/template-compose", asyncHandler(async (req, res) => {
    const parsed = composeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid compose request", details: parsed.error.issues });
    }

    const projectId = String(req.params.id);
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found", projectId });
    }

    const { templateIds, projectName, customizations } = parsed.data;

    const result = componentTemplateRegistryService.composeFromTemplates(
      templateIds,
      projectName,
      customizations,
    );

    if (!result.composedCode) {
      return res.status(400).json({ error: "No valid templates found for composition", templateIds });
    }

    await storage.updateProject(projectId, {
      generatedCode: result.composedCode,
      generatedFiles: [
        {
          path: "App.jsx",
          content: result.composedCode,
        },
      ],
    });

    logger.info("Template composition completed", {
      projectId,
      templatesUsed: result.templatesUsed,
      complexity: result.estimatedComplexity,
    });

    return res.json(result);
  }));

  router.post("/:id/template-suggest", asyncHandler(async (req, res) => {
    const parsed = suggestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid suggest request", details: parsed.error.issues });
    }

    const projectId = String(req.params.id);
    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found", projectId });
    }

    const { prompt, maxSuggestions } = parsed.data;

    const suggestions = componentTemplateRegistryService.suggestTemplatesForPrompt(prompt, maxSuggestions);

    const result = suggestions.map(s => ({
      id: s.template.id,
      name: s.template.name,
      category: s.template.category,
      description: s.template.description,
      tags: s.template.tags,
      complexity: s.template.complexity,
      successRate: s.template.successRate,
      relevance: s.relevance,
    }));

    return res.json(result);
  }));
}
