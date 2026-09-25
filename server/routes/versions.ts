import { Router } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";

const router = Router();

router.get("/:id/versions", asyncHandler(async (req, res) => {
  try {
    const versions = await storage.getProjectVersions(req.params.id as string);
    res.json(versions);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const createVersionSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  isAutoSave: z.boolean().optional(),
});

router.post("/:id/versions", asyncHandler(async (req, res) => {
  try {
    const parsed = createVersionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
    }

    const version = await storage.createVersion(
      req.params.id as string,
      parsed.data.name,
      parsed.data.description,
      parsed.data.isAutoSave
    );

    if (!version) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.status(201).json(version);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:id/versions/:versionId/restore", asyncHandler(async (req, res) => {
  try {
    const project = await storage.restoreVersion(req.params.id as string, req.params.versionId as string);
    
    if (!project) {
      return res.status(404).json({ error: "Version or project not found" });
    }

    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/:id/versions/:versionId", asyncHandler(async (req, res) => {
  try {
    const deleted = await storage.deleteVersion(req.params.id as string, req.params.versionId as string);
    
    if (!deleted) {
      return res.status(404).json({ error: "Version not found" });
    }

    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

export default router;
