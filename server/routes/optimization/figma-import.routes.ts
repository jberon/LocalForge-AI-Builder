import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler";
import { figmaImportService } from "../../services/figma-import.service";

const figmaFetchSchema = z.object({
  figmaUrl: z.string().min(1, "Figma URL is required"),
  accessToken: z.string().min(1, "Figma access token is required"),
});

const figmaValidateUrlSchema = z.object({
  url: z.string().min(1, "URL is required"),
});

const router = Router();

router.post(
  "/fetch",
  asyncHandler(async (req, res) => {
    const parsed = figmaFetchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid request",
        details: parsed.error.issues,
      });
    }

    const { figmaUrl, accessToken } = parsed.data;
    const result = await figmaImportService.fetchDesign(figmaUrl, accessToken);

    if (result.status === "error") {
      return res.status(400).json({
        error: result.error,
        id: result.id,
      });
    }

    return res.json({
      id: result.id,
      fileName: result.fileName,
      frameNames: result.frameNames,
      previewImageUrl: result.previewImageUrl,
      colors: result.colors,
      fonts: result.fonts,
      nodeCount: figmaImportService.countNodes(result.nodeTree),
      structuredPrompt: result.structuredPrompt,
      framePrompts: result.framePrompts,
    });
  })
);

router.post(
  "/validate-url",
  asyncHandler(async (req, res) => {
    const parsed_body = figmaValidateUrlSchema.safeParse(req.body);
    if (!parsed_body.success) {
      return res.status(400).json({ valid: false, error: "URL is required" });
    }
    const parsed = figmaImportService.parseUrl(parsed_body.data.url);
    return res.json({
      valid: !!parsed,
      fileKey: parsed?.fileKey || null,
      nodeId: parsed?.nodeId || null,
    });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const result = figmaImportService.getImport(req.params.id);
    if (!result) {
      return res.status(404).json({ error: "Import not found" });
    }
    return res.json({
      id: result.id,
      fileName: result.fileName,
      frameNames: result.frameNames,
      previewImageUrl: result.previewImageUrl,
      colors: result.colors,
      fonts: result.fonts,
      structuredPrompt: result.structuredPrompt,
      status: result.status,
    });
  })
);

export default router;
