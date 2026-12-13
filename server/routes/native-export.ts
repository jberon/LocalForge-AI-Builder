import { Router } from "express";
import { storage } from "../storage";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { nativeExportService, type NativeTarget } from "../services/native-export.service";
import { logger } from "../lib/logger";

const router = Router();

const nativeExportSchema = z.object({
  target: z.enum(["capacitor", "electron", "pwa"]),
  appName: z.string().min(1).max(100).optional(),
  appId: z.string().min(1).max(200).optional(),
  appVersion: z.string().default("1.0.0"),
  appDescription: z.string().max(500).default(""),
  platforms: z.array(z.string()).default(["ios", "android"]),
  includeInPackage: z.boolean().default(true),
});

router.post("/:id/native-export", asyncHandler(async (req, res) => {
  const parsed = nativeExportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const project = await storage.getProject(req.params.id as string);
  if (!project) {
    return res.status(404).json({ error: "Project not found" });
  }

  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const config = {
    target: parsed.data.target as NativeTarget,
    appName: parsed.data.appName || project.name,
    appId: parsed.data.appId || `com.localforge.${safeName}`,
    appVersion: parsed.data.appVersion,
    appDescription: parsed.data.appDescription || project.description || "",
    platforms: parsed.data.platforms,
  };

  const scaffoldFiles = nativeExportService.generateScaffolding(config);

  if (parsed.data.includeInPackage) {
    const archiver = await import("archiver");

    const projectFiles = project.generatedFiles || [];
    const archiveName = `${safeName}-${parsed.data.target}`;

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${archiveName}.zip"`);

    const archive = archiver.default("zip", { zlib: { level: 9 } });
    archive.pipe(res);

    for (const file of projectFiles) {
      let normalized = file.path.replace(/\\/g, "/").replace(/^\/+/, "");
      if (!normalized.includes("..") && normalized.length > 0) {
        archive.append(file.content, { name: normalized });
      }
    }

    for (const file of scaffoldFiles) {
      archive.append(file.content, { name: file.path });
    }

    await archive.finalize();
    logger.info("Native export package created", { target: parsed.data.target, projectId: req.params.id, files: scaffoldFiles.length });
  } else {
    res.json({
      target: parsed.data.target,
      config,
      files: scaffoldFiles.map(f => ({ path: f.path, size: f.content.length })),
      scaffolding: scaffoldFiles,
    });
  }
}));

router.get("/:id/native-export/targets", asyncHandler(async (_req, res) => {
  res.json({
    targets: [
      {
        id: "capacitor",
        name: "iOS & Android (Capacitor)",
        description: "Build native mobile apps for the App Store and Google Play. Your React app runs inside a native shell with access to device APIs.",
        platforms: ["ios", "android"],
        requirements: ["Xcode 15+ (iOS)", "Android Studio (Android)", "Node.js 18+"],
        appStoreReady: true,
      },
      {
        id: "electron",
        name: "Desktop (Electron)",
        description: "Build desktop apps for macOS, Windows, and Linux. Submit to the Mac App Store or distribute directly.",
        platforms: ["mac", "windows", "linux"],
        requirements: ["Node.js 18+", "electron-builder"],
        appStoreReady: true,
      },
      {
        id: "pwa",
        name: "Progressive Web App",
        description: "Make your app installable from the browser. Works offline with service workers. No app store needed.",
        platforms: ["web"],
        requirements: ["HTTPS hosting"],
        appStoreReady: false,
      },
    ],
  });
}));

export default router;
