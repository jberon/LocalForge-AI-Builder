import { Router } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import { logger } from "../lib/logger";
import { snapshotService } from "../services/snapshot.service";

const router = Router();

const updateFileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
});

router.patch("/:id/files", asyncHandler(async (req, res) => {
  try {
    const parsed = updateFileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    const fileIndex = files.findIndex(f => f.path === parsed.data.path);
    
    if (fileIndex >= 0) {
      files[fileIndex] = { path: parsed.data.path, content: parsed.data.content };
    } else {
      files.push({ path: parsed.data.path, content: parsed.data.content });
    }

    const updatedProject = await storage.updateProject(req.params.id as string, {
      generatedFiles: files,
    });

    snapshotService.captureSnapshot(req.params.id, "manual_edit", `File edited: ${parsed.data.path}`).catch((err) => {
      logger.warn("[snapshot] Capture failed after file edit (non-blocking)", { projectId: req.params.id, error: getErrorMessage(err) });
    });

    res.json(updatedProject);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:id/files", asyncHandler(async (req, res) => {
  try {
    const parsed = updateFileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    const existingFile = files.find(f => f.path === parsed.data.path);
    
    if (existingFile) {
      return res.status(409).json({ error: "File already exists" });
    }

    files.push({ path: parsed.data.path, content: parsed.data.content });

    const updatedProject = await storage.updateProject(req.params.id as string, {
      generatedFiles: files,
    });

    snapshotService.captureSnapshot(req.params.id, "manual_edit", `File created: ${parsed.data.path}`).catch((err) => {
      logger.warn("[snapshot] Capture failed after file create (non-blocking)", { projectId: req.params.id, error: getErrorMessage(err) });
    });

    res.json(updatedProject);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const deleteFileSchema = z.object({
  path: z.string().min(1),
});

router.delete("/:id/files", asyncHandler(async (req, res) => {
  try {
    const parsed = deleteFileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }
    const filePath = parsed.data.path;
    
    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    const fileIndex = files.findIndex(f => f.path === filePath);
    
    if (fileIndex < 0) {
      return res.status(404).json({ error: "File not found" });
    }

    files.splice(fileIndex, 1);

    const updatedProject = await storage.updateProject(req.params.id as string, {
      generatedFiles: files,
    });

    snapshotService.captureSnapshot(req.params.id, "manual_edit", `File deleted: ${filePath}`).catch((err) => {
      logger.warn("[snapshot] Capture failed after file delete (non-blocking)", { projectId: req.params.id, error: getErrorMessage(err) });
    });

    res.json(updatedProject);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

export default router;
