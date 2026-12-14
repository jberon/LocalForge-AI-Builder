import { Router } from "express";
import path from "path";
import { randomUUID } from "crypto";
import { storage } from "../storage";
import { getOwnerScope } from "../lib/public-demo";
import { insertProjectSchema, publishedApps as publishedAppsTable } from "@shared/schema";
import { z } from "zod";
import archiver from "archiver";
import logger from "../lib/logger";
import { asyncHandler } from "../lib/async-handler";
import { generationTracker } from "../services/generation-tracker.service";
import { qualityScorecardService } from "../services/quality-scorecard.service";
import { getErrorMessage } from "../lib/errors";
import { db } from "../db";
import { eq } from "drizzle-orm";
import { rekeyStarterCopy } from "../services/starter-copy.service";

function sanitizeFilePath(filePath: string): string | null {
  const cleaned = filePath
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\.\.\//g, "")
    .replace(/\/\.\.\//g, "/");
  const normalized = path.posix.normalize(cleaned);
  if (normalized.startsWith("..") || normalized.startsWith("/") || normalized.includes("..")) {
    return null;
  }
  return normalized;
}

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  try {
    if (req.query.full === "true") {
      const projects = await storage.getProjects();
      res.json(projects);
    } else {
      const summaries = await storage.getProjectSummaries();
      res.json(summaries);
    }
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/status/generations", asyncHandler(async (_req, res) => {
  try {
    let statuses = generationTracker.getAllStatuses();
    let activeCount = generationTracker.getActiveCount();
    if (getOwnerScope() !== undefined) {
      // Public demo: only report generations for this visitor's projects.
      const owned = new Set((await storage.getProjectSummaries()).map(p => p.id));
      statuses = statuses.filter(s => owned.has(s.projectId));
      activeCount = statuses.filter(s => s.status === "generating").length;
    }
    res.json({ activeCount, statuses });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:id/generation-status", asyncHandler(async (req, res) => {
  try {
    const status = generationTracker.getStatus(String(req.params.id));
    res.json(status);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:id", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/", asyncHandler(async (req, res) => {
  try {
    const parsed = insertProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid project data", details: parsed.error.issues });
    }
    const project = await storage.createProject({
      name: parsed.data.name || "New Project",
      messages: parsed.data.messages || [],
      description: parsed.data.description,
    });
    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const importProjectSchema = z.object({
  name: z.string().min(1).max(100),
  files: z.array(z.object({
    path: z.string().min(1),
    content: z.string(),
  })).min(1),
  description: z.string().optional(),
});

router.post("/import", asyncHandler(async (req, res) => {
  try {
    const parsed = importProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid import data", details: parsed.error.issues });
    }

    const sanitizedFiles = parsed.data.files
      .map(f => {
        const safePath = sanitizeFilePath(f.path);
        if (!safePath) return null;
        return { path: safePath, content: f.content };
      })
      .filter((f): f is { path: string; content: string } => f !== null);

    if (sanitizedFiles.length === 0) {
      return res.status(400).json({ error: "No valid files provided" });
    }

    const mainFile = sanitizedFiles.find(f =>
      f.path === "index.html" || f.path === "App.tsx" || f.path === "App.jsx" ||
      f.path === "src/App.tsx" || f.path === "src/App.jsx" || f.path === "index.js" || f.path === "index.ts"
    );
    const generatedCode = mainFile?.content || sanitizedFiles[0].content;

    const project = await storage.createProject({
      name: parsed.data.name,
      description: parsed.data.description || `Imported project with ${sanitizedFiles.length} files`,
      messages: [{
        id: randomUUID(),
        role: "assistant" as const,
        content: `Project imported with ${sanitizedFiles.length} files: ${sanitizedFiles.map(f => f.path).join(", ")}`,
        timestamp: Date.now(),
      }],
    });

    const updated = await storage.updateProject(project.id, {
      generatedFiles: sanitizedFiles,
      generatedCode,
    });

    res.json(updated || project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  try {
    const deleted = await storage.deleteProject(req.params.id as string);
    if (!deleted) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const updateProjectSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().optional(),
  generatedCode: z.string().optional(),
});

router.put("/:id", asyncHandler(async (req, res) => {
  try {
    const parsed = updateProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const existing = await storage.getProject(req.params.id as string);
    if (!existing) {
      return res.status(404).json({ error: "Project not found" });
    }

    const project = await storage.updateProject(req.params.id as string, parsed.data);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const updateNameSchema = z.object({
  name: z.string().min(1).max(100),
});

router.patch("/:id/name", asyncHandler(async (req, res) => {
  try {
    const parsed = updateNameSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const project = await storage.updateProject(req.params.id as string, {
      name: parsed.data.name,
    });

    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const updateCodeSchema = z.object({
  generatedCode: z.string(),
});

router.patch("/:id/code", asyncHandler(async (req, res) => {
  try {
    const parsed = updateCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const project = await storage.updateProject(req.params.id as string, {
      generatedCode: parsed.data.generatedCode,
    });

    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json(project);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.post("/:id/duplicate", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(String(req.params.id));
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const copied = rekeyStarterCopy(project.generatedCode, project.generatedFiles);
    const newProject = await storage.createProject({
      name: `${project.name} (copy)`,
      messages: [],
      description: project.description,
    });

    if (project.generatedCode) {
      await storage.updateProject(newProject.id, {
        generatedCode: copied?.generatedCode ?? project.generatedCode,
        generatedFiles: copied?.generatedFiles ?? project.generatedFiles,
        dataModel: project.dataModel,
      });
    }

    const updated = await storage.getProject(newProject.id);
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:id/quality-score", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(String(req.params.id));
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const code = project.generatedCode || "";
    const prompt = project.lastPrompt || "";

    if (!code.trim()) {
      return res.json({
        compileCheck: { passed: false, errors: ["No code generated yet"] },
        renderCheck: { passed: false, errors: ["No code generated yet"] },
        promptMatchScore: 0,
        overallGrade: "F" as const,
        timestamp: new Date().toISOString(),
      });
    }

    const score = await qualityScorecardService.evaluate(code, prompt);
    res.json(score);
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

const packageSchema = z.object({
  format: z.enum(["zip"]).default("zip"),
  includeDocker: z.boolean().default(false),
  includeCICD: z.boolean().default(false),
  includeEnvTemplate: z.boolean().default(false),
  includeTests: z.boolean().default(false),
});

function generateDockerfile(safeName: string, isFullStack: boolean): string {
  if (isFullStack) {
    return `FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./
RUN npm ci --production
EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
`;
  }
  return `FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
`;
}

function generateDockerCompose(safeName: string, isFullStack: boolean): string {
  const services: string[] = [`  app:
    build: .
    ports:
      - "3000:${isFullStack ? "3000" : "80"}"
    restart: unless-stopped`];

  if (isFullStack) {
    services[0] += `
    environment:
      - DATABASE_URL=postgresql://postgres:postgres@db:5432/${safeName}
      - NODE_ENV=production
    depends_on:
      - db`;
    services.push(`  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: ${safeName}
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"`);
  }

  let compose = `version: "3.8"
services:
${services.join("\n\n")}`;

  if (isFullStack) {
    compose += `

volumes:
  pgdata:`;
  }

  return compose + "\n";
}

function generateGithubActions(safeName: string): string {
  return `name: CI/CD

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npm test --if-present
`;
}

function generateEnvTemplate(isFullStack: boolean): string {
  let env = `# Application
NODE_ENV=development
PORT=3000
`;
  if (isFullStack) {
    env += `
# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/myapp
`;
  }
  return env;
}

function generateTestSetup(): string {
  return `import { describe, it, expect } from "vitest";

describe("App", () => {
  it("should pass a basic test", () => {
    expect(true).toBe(true);
  });
});
`;
}

router.post("/:id/package", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    if (files.length === 0) {
      return res.status(400).json({ error: "No files to package" });
    }

    const parsed = packageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
    }

    const config = parsed.data;
    const safeName = (project.name || "project").replace(/[^a-zA-Z0-9_-]/g, "_");
    const isFullStack = files.some(f =>
      f.path?.includes("server") || f.path?.includes("api") || f.path?.includes("routes")
    );

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}-project.zip"`);

    const archive = archiver("zip", { zlib: { level: 9 } });

    archive.on("error", (err) => {
      logger.error("Package archive error", { error: err.message, projectId: req.params.id });
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to create package" });
      }
    });

    archive.pipe(res);

    for (const file of files) {
      if (file.path && file.content != null) {
        const safePath = sanitizeFilePath(file.path);
        if (safePath) {
          archive.append(file.content, { name: `${safeName}/${safePath}` });
        }
      }
    }

    if (config.includeDocker) {
      archive.append(generateDockerfile(safeName, isFullStack), { name: `${safeName}/Dockerfile` });
      archive.append(generateDockerCompose(safeName, isFullStack), { name: `${safeName}/docker-compose.yml` });
      archive.append(".env\nnode_modules/\ndist/\n", { name: `${safeName}/.dockerignore` });
    }

    if (config.includeCICD) {
      archive.append(generateGithubActions(safeName), { name: `${safeName}/.github/workflows/ci.yml` });
    }

    if (config.includeEnvTemplate) {
      archive.append(generateEnvTemplate(isFullStack), { name: `${safeName}/.env.example` });
    }

    if (config.includeTests) {
      archive.append(generateTestSetup(), { name: `${safeName}/tests/app.test.ts` });
    }

    const readme = `# ${project.name || safeName}

${project.description || "Generated by LocalForge"}

## Getting Started

\`\`\`bash
npm install
npm run dev
\`\`\`
${config.includeDocker ? `
## Docker

\`\`\`bash
docker-compose up -d
\`\`\`
` : ""}
`;
    archive.append(readme, { name: `${safeName}/README.md` });

    await archive.finalize();
  } catch (error: unknown) {
    if (!res.headersSent) {
      res.status(500).json({ error: getErrorMessage(error) });
    }
  }
}));

router.get("/:id/download", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    if (files.length === 0) {
      return res.status(400).json({ error: "No files to download" });
    }

    const safeName = (project.name || "project").replace(/[^a-zA-Z0-9_-]/g, "_");

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.zip"`);

    const archive = archiver("zip", { zlib: { level: 9 } });

    archive.on("error", (err) => {
      logger.error("Archive error", { error: err.message, projectId: req.params.id });
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to create archive" });
      }
    });

    archive.pipe(res);

    for (const file of files) {
      if (file.path && file.content != null) {
        const safePath = sanitizeFilePath(file.path);
        if (safePath) {
          archive.append(file.content, { name: safePath });
        }
      }
    }

    await archive.finalize();
  } catch (error: unknown) {
    if (!res.headersSent) {
      res.status(500).json({ error: getErrorMessage(error) });
    }
  }
}));

interface PublishedApp {
  projectId: string;
  projectName: string;
  html: string;
  publishedAt: number;
  url: string;
}

function extractImportsFromFiles(files: Array<{ path: string; content: string }>): string[] {
  const imports = new Set<string>();
  const importRegex = /import\s+(?:(?:\*\s+as\s+\w+)|(?:\{[^}]+\})|(?:\w+))?\s*(?:,\s*(?:\{[^}]+\}|\w+))?\s*from\s+['"]([^'"./][^'"]*)['"]/g;
  
  for (const file of files) {
    if (!file.path?.match(/\.(tsx?|jsx?)$/)) continue;
    let match;
    while ((match = importRegex.exec(file.content)) !== null) {
      const pkg = match[1];
      const basePkg = pkg.startsWith("@") ? pkg.split("/").slice(0, 2).join("/") : pkg.split("/")[0];
      if (basePkg !== "react" && basePkg !== "react-dom") {
        imports.add(basePkg);
      }
    }
  }
  return Array.from(imports);
}

function stripImportsAndExports(code: string): string {
  return code
    .replace(/^import\s+.*from\s+['"][^'"]*['"];?\s*$/gm, "")
    .replace(/^import\s+['"][^'"]*['"];?\s*$/gm, "")
    .replace(/^export\s+default\s+/gm, "")
    .replace(/^export\s+/gm, "")
    .trim();
}

function bundleProjectToHtml(projectName: string, files: Array<{ path: string; content: string }>, generatedCode?: string | null): string {
  const cssFiles = files.filter(f => f.path?.endsWith(".css"));
  const jsFiles = files.filter(f => f.path?.endsWith(".tsx") || f.path?.endsWith(".ts") || f.path?.endsWith(".jsx") || f.path?.endsWith(".js"));
  const jsonFiles = files.filter(f => f.path?.endsWith(".json") && !f.path?.includes("package.json") && !f.path?.includes("tsconfig"));

  const cssContent = cssFiles
    .map(f => f.content
      .replace(/@tailwind\s+\w+;/g, "")
      .replace(/@import\s+[^;]+;/g, "")
      .trim()
    )
    .filter(c => c.length > 0)
    .join("\n");

  const externalPackages = extractImportsFromFiles(jsFiles);

  const cdnScripts: string[] = [];
  const knownCDNs: Record<string, string> = {
    "lucide-react": "https://cdn.jsdelivr.net/npm/lucide-react@0.400.0/dist/umd/lucide-react.min.js",
    "recharts": "https://cdn.jsdelivr.net/npm/recharts@2.10.3/umd/Recharts.min.js",
    "framer-motion": "https://cdn.jsdelivr.net/npm/framer-motion@11.0.0/dist/framer-motion.js",
    "axios": "https://cdn.jsdelivr.net/npm/axios@1.7.0/dist/axios.min.js",
    "date-fns": "https://cdn.jsdelivr.net/npm/date-fns@3.6.0/cdn.min.js",
    "chart.js": "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js",
  };

  for (const pkg of externalPackages) {
    if (knownCDNs[pkg]) {
      cdnScripts.push(`  <script src="${knownCDNs[pkg]}" crossorigin></script>`);
    }
  }

  const sortedFiles = [...jsFiles].sort((a, b) => {
    const aIsEntry = a.path.includes("main.") || a.path.includes("App.");
    const bIsEntry = b.path.includes("main.") || b.path.includes("App.");
    if (aIsEntry && !bIsEntry) return 1;
    if (!aIsEntry && bIsEntry) return -1;
    return 0;
  });

  const processedCode = sortedFiles
    .map(f => `// --- ${f.path} ---\n${stripImportsAndExports(f.content)}`)
    .join("\n\n");

  const codeToUse = processedCode || (generatedCode ? stripImportsAndExports(generatedCode) : "");

  const jsonDataScripts = jsonFiles
    .map(f => {
      const varName = f.path.replace(/[^a-zA-Z0-9]/g, "_").replace(/^_+/, "");
      try {
        JSON.parse(f.content);
        return `    window.__DATA_${varName} = ${f.content};`;
      } catch {
        return "";
      }
    })
    .filter(s => s.length > 0)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${projectName}</title>
  <script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <script src="https://cdn.tailwindcss.com"></script>
${cdnScripts.join("\n")}
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; }
    ${cssContent}
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
${jsonDataScripts}
  </script>
  <script type="text/babel" data-type="module">
    const { useState, useEffect, useRef, useCallback, useMemo, useReducer, useContext, createContext, forwardRef, memo, lazy, Suspense, Fragment } = React;
    const { createPortal } = ReactDOM;
    ${codeToUse}
  </script>
</body>
</html>`;
}

router.post("/:id/publish", asyncHandler(async (req, res) => {
  try {
    const project = await storage.getProject(req.params.id as string);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const files = project.generatedFiles || [];
    const generatedCode = project.generatedCode;
    // Published pages are served in an opaque sandbox. Unlike an exported
    // package, they cannot use localStorage and have no preview storage bridge.
    // Reject at the server even when a client bypasses the disabled UI.
    if (files.some(file => file.path === "localforge-starter.json"
      && file.content.includes('"browser-localStorage"'))
      || generatedCode?.includes("__LOCALFORGE_PREVIEW_STORE__")) {
      return res.status(400).json({
        error: "Browser-local starters cannot be published here: published pages have no localStorage or private preview storage bridge. Download the package and host it on your own origin instead.",
      });
    }
    if (files.length === 0 && !generatedCode) {
      return res.status(400).json({ error: "No code to publish. Generate some code first." });
    }

    const html = bundleProjectToHtml(project.name || "App", files, generatedCode);
    const publishUrl = `/api/published/${project.id}`;

    const published: PublishedApp = {
      projectId: project.id,
      projectName: project.name || "App",
      html,
      publishedAt: Date.now(),
      url: publishUrl,
    };

    await db!.insert(publishedAppsTable).values({
      projectId: project.id,
      projectName: published.projectName,
      html: published.html,
      publishedAt: published.publishedAt,
      url: published.url,
    }).onConflictDoUpdate({
      target: publishedAppsTable.projectId,
      set: {
        projectName: published.projectName,
        html: published.html,
        publishedAt: published.publishedAt,
        url: published.url,
      },
    });

    logger.info("Project published", { projectId: project.id, name: project.name });

    res.json({
      success: true,
      url: publishUrl,
      publishedAt: published.publishedAt,
      projectName: published.projectName,
    });
  } catch (error: unknown) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}));

router.get("/:id/publish/status", asyncHandler(async (req, res) => {
  const [published] = await db!.select().from(publishedAppsTable).where(eq(publishedAppsTable.projectId, req.params.id as string)).limit(1);
  if (!published) {
    return res.json({ published: false });
  }
  res.json({
    published: true,
    url: published.url,
    publishedAt: published.publishedAt,
    projectName: published.projectName,
  });
}));

router.delete("/:id/publish", asyncHandler(async (req, res) => {
  const result = await db!.delete(publishedAppsTable).where(eq(publishedAppsTable.projectId, req.params.id as string));
  res.json({ success: (result.rowCount ?? 0) > 0 });
}));

export default router;

export async function getPublishedApp(projectId: string): Promise<PublishedApp | undefined> {
  const [row] = await db!.select().from(publishedAppsTable).where(eq(publishedAppsTable.projectId, projectId)).limit(1);
  return row || undefined;
}
