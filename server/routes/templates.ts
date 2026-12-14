import { Router } from "express";
import { storage } from "../storage";
import { runAsGrantedRead } from "../lib/public-demo";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import { assembleProvenStarter, createProjectFromProvenStarter, getProvenStarter } from "../services/proven-starters.service";
import { templateGalleryService } from "../services/template-gallery.service";

const router = Router();

router.get("/proven-starters", (_req, res) => {
  res.json(templateGalleryService.getApplicationStarters());
});

router.get("/proven-starters/:id", (req, res) => {
  const starter = getProvenStarter(String(req.params.id));
  if (!starter) return res.status(404).json({ error: "Starter not found" });
  res.json(starter);
});

const useStarterSchema = z.object({ name: z.string().trim().min(1).max(120) });
router.post("/proven-starters/:id/use", asyncHandler(async (req, res) => {
  const parsed = useStarterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "A project name is required" });
  if (!getProvenStarter(String(req.params.id))) return res.status(404).json({ error: "Starter not found" });
  const project = await createProjectFromProvenStarter(String(req.params.id), parsed.data.name);
  return res.status(201).json(project);
}));

// Read-only assembly contract for the next scoped-generation phase. Instance ID
// is required so browser-local data namespaces never collide; this does not
// create a project or run generated code.
router.post("/proven-starters/:id/assemble", (req, res) => {
  const parsed = z.object({ instanceId: z.string().uuid() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "A valid instanceId UUID is required" });
  try {
    return res.json(assembleProvenStarter(String(req.params.id), parsed.data.instanceId));
  } catch {
    return res.status(404).json({ error: "Starter not found" });
  }
});

const createProjectTemplateSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().min(1).max(2000),
  category: z.string().min(1).max(30),
  coverImage: z.string().nullable().optional(),
  sourceProjectId: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const updateProjectTemplateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().min(1).max(2000).optional(),
  category: z.string().min(1).max(30).optional(),
  coverImage: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

router.get("/project-templates", asyncHandler(async (req, res) => {
  try {
    const category = req.query.category as string | undefined;
    const templates = await storage.getProjectTemplates(category);
    res.json(templates);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/project-templates/:id", asyncHandler(async (req, res) => {
  try {
    const template = await storage.getProjectTemplate(req.params.id as string);
    if (!template) return res.status(404).json({ error: "Template not found" });
    res.json(template);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/projects/:id/save-as-template", asyncHandler(async (req, res) => {
  try {
    const parsed = createProjectTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }
    const project = await storage.getProject(req.params.id as string);
    if (!project) return res.status(404).json({ error: "Source project not found" });
    const template = await storage.createProjectTemplate({
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      coverImage: parsed.data.coverImage ?? null,
      sourceProjectId: project.id,
      generatedCode: project.generatedCode ?? null,
      generatedFiles: project.generatedFiles ?? [],
      dataModel: project.dataModel ?? null,
      tags: parsed.data.tags ?? [],
    });
    res.status(201).json(template);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.patch("/project-templates/:id", asyncHandler(async (req, res) => {
  try {
    const parsed = updateProjectTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }
    const updated = await storage.updateProjectTemplate(req.params.id as string, parsed.data);
    if (!updated) return res.status(404).json({ error: "Template not found" });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/project-templates/:id", asyncHandler(async (req, res) => {
  try {
    const ok = await storage.deleteProjectTemplate(req.params.id as string);
    if (!ok) return res.status(404).json({ error: "Template not found" });
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const useProjectTemplateSchema = z.object({
  name: z.string().min(1).max(120),
});

router.post("/project-templates/:id/use", asyncHandler(async (req, res) => {
  try {
    const parsed = useProjectTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }
    const project = await storage.createProjectFromTemplate(req.params.id as string, parsed.data.name);
    if (!project) return res.status(404).json({ error: "Template not found" });
    res.status(201).json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/templates", asyncHandler(async (req, res) => {
  try {
    const category = req.query.category as string | undefined;
    const templates = await storage.getPromptTemplates(category);
    res.json(templates);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/templates/:id", asyncHandler(async (req, res) => {
  try {
    const template = await storage.getPromptTemplate(req.params.id as string);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.json(template);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/templates/:id/use", asyncHandler(async (req, res) => {
  try {
    const template = await storage.getPromptTemplate(req.params.id as string);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    await storage.incrementTemplateUsage(req.params.id as string);
    const createProject = req.body?.createProject === true;
    if (createProject) {
      const project = await storage.createProject({
        name: template.name,
        description: template.description,
        messages: [],
        lastPrompt: template.prompt,
      } as any);
      return res.status(201).json({
        template: { ...template, usageCount: template.usageCount + 1 },
        project,
      });
    }
    res.json({ ...template, usageCount: template.usageCount + 1 });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/design-presets", asyncHandler(async (req, res) => {
  try {
    const category = req.query.category as string | undefined;
    const presets = await storage.getDesignPresets(category);
    res.json(presets);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/design-presets/:id", asyncHandler(async (req, res) => {
  try {
    const preset = await storage.getDesignPreset(req.params.id as string);
    if (!preset) {
      return res.status(404).json({ error: "Design preset not found" });
    }
    res.json(preset);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/components", asyncHandler(async (req, res) => {
  try {
    const category = req.query.category as string | undefined;
    const components = await storage.getComponentEntries(category);
    res.json(components);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/components/:id", asyncHandler(async (req, res) => {
  try {
    const component = await storage.getComponentEntry(req.params.id as string);
    if (!component) {
      return res.status(404).json({ error: "Component not found" });
    }
    res.json(component);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/components/:id/use", asyncHandler(async (req, res) => {
  try {
    const component = await storage.getComponentEntry(req.params.id as string);
    if (!component) {
      return res.status(404).json({ error: "Component not found" });
    }
    await storage.incrementComponentUsage(req.params.id as string);
    res.json({ ...component, usageCount: component.usageCount + 1 });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const forkProjectSchema = z.object({
  name: z.string().min(1, "Name is required"),
});

router.post("/projects/:id/fork", asyncHandler(async (req, res) => {
  try {
    const parsed = forkProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }

    const forked = await storage.forkProject(req.params.id as string, parsed.data.name);
    if (!forked) {
      return res.status(404).json({ error: "Source project not found" });
    }
    res.status(201).json(forked);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const shareTokenSchema = z.object({
  expiresInMs: z.number().positive().optional(),
});

router.post("/projects/:id/share", asyncHandler(async (req, res) => {
  try {
    const parsed = shareTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }

    const token = await storage.createShareToken(req.params.id as string, parsed.data.expiresInMs);
    res.status(201).json(token);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/projects/:id/share", asyncHandler(async (req, res) => {
  try {
    const tokens = await storage.getShareTokensForProject(req.params.id as string);
    res.json(tokens);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/share/:tokenId", asyncHandler(async (req, res) => {
  try {
    const revoked = await storage.revokeShareToken(req.params.tokenId as string);
    if (!revoked) {
      return res.status(404).json({ error: "Share token not found" });
    }
    res.status(200).json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/shared/:token", asyncHandler(async (req, res) => {
  try {
    const shareToken = await storage.getShareTokenByToken(req.params.token as string);
    if (!shareToken) {
      return res.status(404).json({ error: "Share token not found" });
    }

    if (shareToken.expiresAt && shareToken.expiresAt < Date.now()) {
      return res.status(404).json({ error: "Share token expired" });
    }

    // A valid, unexpired share token is the owner's explicit grant to read.
    const project = await runAsGrantedRead(() => storage.getProject(shareToken.projectId));
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const importJobSchema = z.object({
  sourceUrl: z.string().url("Invalid URL"),
});

router.post("/import", asyncHandler(async (req, res) => {
  try {
    const parsed = importJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request body", details: parsed.error });
    }

    const job = await storage.createImportJob(parsed.data.sourceUrl);
    res.status(201).json(job);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/import/:id", asyncHandler(async (req, res) => {
  try {
    const job = await storage.getImportJob(req.params.id as string);
    if (!job) {
      return res.status(404).json({ error: "Import job not found" });
    }
    res.json(job);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

export default router;
