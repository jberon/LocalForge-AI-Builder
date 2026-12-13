import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { budgetControlService } from "../services/budget-control.service";
import { getErrorMessage } from "../lib/errors";

const router = Router();

router.get("/:id/budget", asyncHandler(async (req, res) => {
  try {
    const projectId = req.params.id as string;
    const status = await budgetControlService.checkBudget(projectId);
    res.json(status);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.put("/:id/budget", asyncHandler(async (req, res) => {
  try {
    const projectId = req.params.id as string;

    const schema = z.object({
      tokenLimit: z.number().int().positive().nullable(),
      costLimit: z.number().positive().nullable(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid budget data", details: parsed.error.issues });
    }

    await budgetControlService.setLimits(projectId, parsed.data.tokenLimit, parsed.data.costLimit);
    const status = await budgetControlService.checkBudget(projectId);
    res.json(status);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

export default router;
