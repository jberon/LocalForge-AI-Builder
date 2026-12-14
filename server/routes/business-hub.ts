import { Router } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { businessHubService, getAllExecutives, generateSingleDeliverablePdf, generateStrategyPackPdf, generateMarkdownExport, generateStrategyPackMarkdown } from "../services/business-hub";
import { createSSEConnection } from "../lib/sse";
import { logger } from "../lib/logger";
import archiver from "archiver";

const router = Router();

router.get("/:id/business-hub", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  let hub = await storage.getBusinessHub(projectId);
  const session = businessHubService.getSession(projectId);
  const executives = getAllExecutives();

  res.json({
    hub: hub || null,
    isRunning: !!session,
    currentPhase: session?.phase || null,
    executives: executives.map(e => ({
      id: e.id,
      name: e.name,
      title: e.title,
      emoji: e.emoji,
      expertise: e.expertise,
      budgetPhilosophy: e.budgetPhilosophy,
    })),
  });
}));

const startSchema = z.object({
  budget: z.number().min(0).max(10000000),
  config: z.object({
    pace: z.enum(["careful", "balanced", "fast"]).default("balanced"),
    focusAreas: z.array(z.string()).default(["marketing", "growth", "monetization"]),
    maxIterations: z.number().min(1).max(50).default(5),
    webSearchEnabled: z.boolean().default(true),
  }).prefault({}),
  serperApiKey: z.string().optional(),
});

router.post("/:id/business-hub/start", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  try {
    const hub = await businessHubService.startSession(projectId, parsed.data.budget, parsed.data.config, parsed.data.serperApiKey);
    res.json({ hub, started: true });
  } catch (err: any) {
    res.status(409).json({ error: err.message });
  }
}));

router.post("/:id/business-hub/stop", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  await businessHubService.stopSession(projectId);
  res.json({ stopped: true });
}));

router.get("/:id/business-hub/stream", (req, res) => {
  const projectId = req.params.id;

  const sseConn = createSSEConnection(req, res, `business-hub-${projectId}`);
  if (!sseConn.isConnected()) return;

  const writer = {
    write(event: string, data: unknown) {
      sseConn.send(event, data);
    },
  };

  businessHubService.addSSEWriter(projectId, writer);

  sseConn.onClose(() => {
    businessHubService.removeSSEWriter(projectId, writer);
  });
});

router.get("/:id/business-hub/activities", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.json({ activities: [] });
  }

  const rawLimit = parseInt(req.query.limit as string) || 50;
  const limit = Math.max(1, Math.min(500, rawLimit));
  const rawOffset = parseInt(req.query.offset as string) || 0;
  const offset = Math.max(0, rawOffset);
  const activities = await storage.getHubActivities(hub.id, limit, offset);
  res.json({ activities });
}));

router.get("/:id/business-hub/deliverables", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.json({ deliverables: [] });
  }

  const type = req.query.type as string | undefined;
  const rawLimit = parseInt(req.query.limit as string) || 100;
  const limit = Math.max(1, Math.min(500, rawLimit));
  const rawOffset = parseInt(req.query.offset as string) || 0;
  const offset = Math.max(0, rawOffset);
  const deliverables = await storage.getHubDeliverables(hub.id, type, limit, offset);
  res.json({ deliverables });
}));

router.patch("/:id/business-hub/deliverables/:delivId", asyncHandler(async (req, res) => {
  const { delivId } = req.params;

  const updateSchema = z.object({
    status: z.enum(["draft", "approved", "executed"]).optional(),
    title: z.string().min(1).optional(),
    content: z.string().min(1).optional(),
  });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  // Only deliverables of this project's hub may be changed.
  const hub = await storage.getBusinessHub(req.params.id);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }
  const updated = await storage.updateHubDeliverable(delivId, parsed.data, hub.id);
  if (!updated) {
    return res.status(404).json({ error: "Deliverable not found" });
  }

  res.json({ deliverable: updated });
}));

const budgetSchema = z.object({
  budget: z.number().min(0).max(10000000),
});

router.patch("/:id/business-hub/budget", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const parsed = budgetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const updated = await storage.updateBusinessHub(hub.id, { budget: parsed.data.budget });
  res.json({ hub: updated });
}));

router.get("/:id/business-hub/goals", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.json({ goals: [] });
  }

  const goals = await storage.getHubGoals(hub.id);
  const total = goals.length;
  const complete = goals.filter(g => g.status === "complete").length;
  const inProgress = goals.filter(g => g.status === "in_progress").length;
  const notStarted = goals.filter(g => g.status === "not_started").length;
  const progressPercent = total > 0 ? Math.round((complete / total) * 100) : 0;

  res.json({ goals, summary: { total, complete, inProgress, notStarted, progressPercent } });
}));

const createGoalSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(2000).optional(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  sourceDeliverableId: z.string().optional(),
});

router.post("/:id/business-hub/goals", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found. Start the executive team first." });
  }

  const parsed = createGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const goal = await storage.createHubGoal({
    hubId: hub.id,
    title: parsed.data.title,
    description: parsed.data.description || null,
    priority: parsed.data.priority,
    sourceDeliverableId: parsed.data.sourceDeliverableId || null,
    status: "not_started",
    notes: null,
  });

  res.json({ goal });
}));

const bulkCreateGoalsSchema = z.object({
  goals: z.array(z.object({
    title: z.string().min(1).max(500),
    description: z.string().max(2000).optional(),
    priority: z.enum(["low", "medium", "high"]).default("medium"),
    sourceDeliverableId: z.string().optional(),
  })).min(1).max(50),
});

router.post("/:id/business-hub/goals/bulk", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const parsed = bulkCreateGoalsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const created = [];
  for (const g of parsed.data.goals) {
    const goal = await storage.createHubGoal({
      hubId: hub.id,
      title: g.title,
      description: g.description || null,
      priority: g.priority,
      sourceDeliverableId: g.sourceDeliverableId || null,
      status: "not_started",
      notes: null,
    });
    created.push(goal);
  }

  res.json({ goals: created });
}));

const updateGoalSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(["not_started", "in_progress", "complete"]).optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  notes: z.string().max(5000).optional(),
});

router.patch("/:id/business-hub/goals/:goalId", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const { goalId } = req.params;

  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const parsed = updateGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const goals = await storage.getHubGoals(hub.id);
  const goal = goals.find(g => g.id === goalId);
  if (!goal) {
    return res.status(404).json({ error: "Goal not found" });
  }

  const updated = await storage.updateHubGoal(goalId, parsed.data);
  if (!updated) {
    return res.status(404).json({ error: "Goal not found" });
  }

  res.json({ goal: updated });
}));

router.delete("/:id/business-hub/goals/:goalId", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const { goalId } = req.params;

  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const goals = await storage.getHubGoals(hub.id);
  const goal = goals.find(g => g.id === goalId);
  if (!goal) {
    return res.status(404).json({ error: "Goal not found" });
  }

  const deleted = await storage.deleteHubGoal(goalId);
  if (!deleted) {
    return res.status(404).json({ error: "Goal not found" });
  }
  res.json({ deleted: true });
}));

router.post("/:id/business-hub/goals/extract", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const deliverables = await storage.getHubDeliverables(hub.id);
  if (deliverables.length === 0) {
    return res.json({ goals: [], message: "No deliverables to extract goals from" });
  }

  const existingGoals = await storage.getHubGoals(hub.id);
  const existingTitles = new Set(existingGoals.map(g => g.title.toLowerCase()));

  const goalCandidates: Array<{ title: string; description: string; priority: string; sourceDeliverableId: string }> = [];

  for (const d of deliverables) {
    const lines = d.content.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const actionMatch = trimmed.match(/^[-*]\s+\*?\*?(?:Action|Goal|Milestone|Target|KPI|Objective|Recommendation)(?:\s*\d*)?[:]*\s*\*?\*?\s*(.+)/i);
      if (actionMatch && actionMatch[1].length > 5 && actionMatch[1].length < 200) {
        const title = actionMatch[1].replace(/\*\*/g, "").trim();
        if (!existingTitles.has(title.toLowerCase())) {
          existingTitles.add(title.toLowerCase());
          goalCandidates.push({
            title,
            description: `Extracted from: ${d.title}`,
            priority: d.type === "growth-roadmap" || d.type === "launch-plan" ? "high" : "medium",
            sourceDeliverableId: d.id,
          });
        }
      }

      const numberedMatch = trimmed.match(/^\d+\.\s+\*?\*?(?:Action|Goal|Milestone|Target|KPI|Objective|Recommendation)(?:\s*\d*)?[:]*\s*\*?\*?\s*(.+)/i);
      if (numberedMatch && numberedMatch[1].length > 5 && numberedMatch[1].length < 200) {
        const title = numberedMatch[1].replace(/\*\*/g, "").trim();
        if (!existingTitles.has(title.toLowerCase())) {
          existingTitles.add(title.toLowerCase());
          goalCandidates.push({
            title,
            description: `Extracted from: ${d.title}`,
            priority: "medium",
            sourceDeliverableId: d.id,
          });
        }
      }
    }
  }

  const created = [];
  for (const gc of goalCandidates.slice(0, 20)) {
    const goal = await storage.createHubGoal({
      hubId: hub.id,
      title: gc.title,
      description: gc.description,
      priority: gc.priority as "low" | "medium" | "high",
      sourceDeliverableId: gc.sourceDeliverableId,
      status: "not_started",
      notes: null,
    });
    created.push(goal);
  }

  res.json({ goals: created, extracted: created.length });
}));

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").substring(0, 100);
}

router.get("/:id/business-hub/deliverables/:delivId/export", asyncHandler(async (req, res) => {
  const { id: projectId, delivId } = req.params;
  const format = (req.query.format as string) || "pdf";

  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  const deliverables = await storage.getHubDeliverables(hub.id);
  const deliverable = deliverables.find(d => d.id === delivId);
  if (!deliverable) {
    return res.status(404).json({ error: "Deliverable not found" });
  }

  const options = {
    projectName: project.name,
    projectDescription: project.description || undefined,
  };

  const safeName = sanitizeFilename(deliverable.title || "deliverable");

  if (format === "markdown" || format === "md") {
    const markdown = generateMarkdownExport(deliverable, options);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.md"`);
    return res.send(markdown);
  }

  const pdfDoc = generateSingleDeliverablePdf(deliverable, options);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.pdf"`);
  pdfDoc.pipe(res);
}));

router.get("/:id/business-hub/export", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const format = (req.query.format as string) || "pdf";
  const statusFilter = (req.query.status as string) || "approved";

  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const hub = await storage.getBusinessHub(projectId);
  if (!hub) {
    return res.status(404).json({ error: "Business hub not found" });
  }

  let deliverables = await storage.getHubDeliverables(hub.id);
  if (statusFilter !== "all") {
    deliverables = deliverables.filter(d => d.status === statusFilter);
  }

  if (deliverables.length === 0) {
    return res.status(404).json({ error: "No deliverables found" });
  }

  const options = {
    projectName: project.name,
    projectDescription: project.description || undefined,
  };

  const safeName = sanitizeFilename(project.name || "strategy-pack");

  if (format === "pdf") {
    const pdfDoc = generateStrategyPackPdf(deliverables, options);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}-strategy-pack.pdf"`);
    pdfDoc.pipe(res);
  } else if (format === "markdown" || format === "md") {
    const markdown = generateStrategyPackMarkdown(deliverables, options);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}-strategy-pack.md"`);
    res.send(markdown);
  } else if (format === "zip") {
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}-strategy-pack.zip"`);

    const archive = archiver("zip", { zlib: { level: 6 } });
    archive.pipe(res);

    for (const d of deliverables) {
      const md = generateMarkdownExport(d, options);
      const fileName = sanitizeFilename(d.title || "deliverable");
      archive.append(md, { name: `${fileName}.md` });
    }

    const packMd = generateStrategyPackMarkdown(deliverables, options);
    archive.append(packMd, { name: "strategy-pack.md" });

    await archive.finalize();
  } else {
    return res.status(400).json({ error: "Invalid format. Use: pdf, markdown, or zip" });
  }
}));

export default router;
