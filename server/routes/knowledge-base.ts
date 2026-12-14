import { Router } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { knowledgeBaseService } from "../services/knowledge-base.service";
import { createSSEConnection } from "../lib/sse";
import { logger } from "../lib/logger";

const router = Router();

router.get("/:id/knowledge-base", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const kb = await storage.getKnowledgeBase(projectId);
  const session = knowledgeBaseService.getSession(projectId);

  res.json({
    knowledgeBase: kb || null,
    isResearching: !!session,
    entryCount: kb ? await storage.getKnowledgeEntryCount(kb.id) : 0,
  });
}));

router.post("/:id/knowledge-base", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  let kb = await storage.getKnowledgeBase(projectId);
  if (kb) {
    return res.json({ knowledgeBase: kb, created: false });
  }

  kb = await storage.createKnowledgeBase({
    projectId,
    name: `${project.name} Knowledge Base`,
    status: "idle",
  });

  res.json({ knowledgeBase: kb, created: true });
}));

const researchSchema = z.object({
  topics: z.array(z.string()).min(1).max(20),
  depth: z.enum(["quick", "standard", "deep"]).default("standard"),
  serperApiKey: z.string().optional(),
});

router.post("/:id/knowledge-base/research", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const parsed = researchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  try {
    await knowledgeBaseService.startResearch(
      projectId,
      parsed.data.topics,
      parsed.data.depth,
      parsed.data.serperApiKey
    );
    res.json({ started: true });
  } catch (err: any) {
    res.status(409).json({ error: err.message });
  }
}));

router.get("/:id/knowledge-base/stream", (req, res) => {
  const projectId = req.params.id;

  const sseConn = createSSEConnection(req, res, `knowledge-base-${projectId}`);
  if (!sseConn.isConnected()) return;

  const writer = {
    write(event: string, data: unknown) {
      sseConn.send(event, data);
    },
  };

  knowledgeBaseService.addSSEWriter(projectId, writer);

  sseConn.onClose(() => {
    knowledgeBaseService.removeSSEWriter(projectId, writer);
  });
});

router.get("/:id/knowledge-base/entries", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const kb = await storage.getKnowledgeBase(projectId);
  if (!kb) {
    return res.json({ entries: [], total: 0 });
  }

  const category = req.query.category as string | undefined;
  const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 100, 1), 500);
  const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

  const entries = await storage.getKnowledgeEntries(kb.id, { category, limit, offset });
  const total = await storage.getKnowledgeEntryCount(kb.id);

  res.json({ entries, total });
}));

const manualEntrySchema = z.object({
  title: z.string().min(1).max(500),
  content: z.string().min(1).max(50000),
  sourceUrl: z.string().url().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

router.post("/:id/knowledge-base/entries", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const parsed = manualEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const entry = await knowledgeBaseService.addManualEntry(projectId, parsed.data);
  res.json({ entry });
}));

router.delete("/:id/knowledge-base/entries/:entryId", asyncHandler(async (req, res) => {
  // Only entries of this project may be deleted.
  const deleted = await storage.deleteKnowledgeEntry(req.params.entryId, req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: "Entry not found" });
  }

  const kb = await storage.getKnowledgeBase(req.params.id);
  if (kb) {
    const count = await storage.getKnowledgeEntryCount(kb.id);
    await storage.updateKnowledgeBase(kb.id, { entryCount: count });
  }

  res.json({ deleted: true });
}));

router.get("/:id/knowledge-base/suggest-topics", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const project = await storage.getProject(projectId);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const topics = await knowledgeBaseService.suggestTopics(projectId);
  res.json({ topics });
}));

router.get("/:id/knowledge-base/search", asyncHandler(async (req, res) => {
  const projectId = req.params.id;
  const query = req.query.q as string;
  if (!query) {
    return res.status(400).json({ error: "Query parameter 'q' is required" });
  }

  const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 10, 1), 50);
  const results = await knowledgeBaseService.search(projectId, query, limit);
  res.json({ results });
}));

router.post("/:id/knowledge-base/stop", asyncHandler(async (req, res) => {
  knowledgeBaseService.stopResearch(req.params.id);
  res.json({ stopped: true });
}));

export default router;
