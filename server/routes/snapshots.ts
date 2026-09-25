import { Router } from "express";
import { snapshotService } from "../services/snapshot.service";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";

const router = Router();

router.get("/:id/snapshots", asyncHandler(async (req, res) => {
  try {
    const pagination = z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }).safeParse(req.query);
    if (!pagination.success) {
      return res.status(400).json({ error: "Invalid pagination", details: pagination.error.errors });
    }
    const { limit, offset } = pagination.data;
    const snapshots = await snapshotService.getTimeline(req.params.id, limit, offset);
    res.json(snapshots);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:id/snapshots/:snapshotId", asyncHandler(async (req, res) => {
  try {
    const snapshot = await storage.getProjectSnapshot(req.params.snapshotId);
    if (!snapshot || snapshot.projectId !== req.params.id) {
      return res.status(404).json({ error: "Snapshot not found" });
    }
    res.json(snapshot);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const createSnapshotSchema = z.object({
  label: z.string().min(1).max(200),
});

router.post("/:id/snapshots", asyncHandler(async (req, res) => {
  try {
    const parsed = createSnapshotSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
    }

    const snapshot = await snapshotService.captureSnapshot(
      req.params.id,
      "manual_edit",
      parsed.data.label
    );

    if (!snapshot) {
      return res.status(400).json({ error: "No changes to snapshot or project not found" });
    }

    res.status(201).json(snapshot);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:id/snapshots/:snapshotId/restore", asyncHandler(async (req, res) => {
  try {
    const result = await snapshotService.restoreSnapshot(req.params.id, req.params.snapshotId);
    if (!result) {
      return res.status(404).json({ error: "Snapshot or project not found" });
    }
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/:id/snapshots/:snapshotId", asyncHandler(async (_req, res) => {
  res.status(400).json({ error: "Deleting individual snapshots is not supported because it would corrupt the diff chain used for restore" });
}));

export default router;
