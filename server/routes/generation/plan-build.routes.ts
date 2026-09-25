import { Router } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import { storage } from "../../storage";
import { LLM_DEFAULTS, getActiveLLMClient } from "../../llm-client";
import { llmSettingsSchema, dataModelSchema, productBriefSchema, type Plan } from "@shared/schema";
import { generateFullStackProject } from "../../code-generator";
import { validateGeneratedCode } from "../../generators/validator";
import { asyncHandler } from "../../lib/async-handler";
import { CODE_GENERATION_SYSTEM as SYSTEM_PROMPT, buildPlanRequestUserPrompt } from "../../prompts/generation";
import {
  PLANNING_SYSTEM_PROMPT,
  getModelForPhase,
  extractLLMLimitations,
  extractCodeFromLLMResponse,
  syncPerformanceProfileFromSettings,
} from "./shared";
import { generateRateLimit } from "../../middleware/rate-limiter";
import { codeQualityPipelineService } from "../../services/code-quality-pipeline.service";
import { promptEnhancerService } from "../../services/prompt-enhancer.service";
import { reviewLearningService } from "../../services/review-learning.service";
import { smartSuggestionsService } from "../../services/smart-suggestions.service";
import { codeSnippetRAGService } from "../../services/code-snippet-rag.service";
import { smartContextService } from "../../services/smart-context.service";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/errors";
import { createSSEConnection } from "../../lib/sse";
import { LLM } from "../../lib/constants";
import { briefDigest, hasCurrentBriefApproval, initialProductBrief, validateBriefForApproval } from "../../services/product-brief.service";

const generateRequestSchema = z.object({
  projectName: z.string().min(1),
  dataModel: dataModelSchema,
  prompt: z.string().optional(),
});

function workingCodeDigest(code: string | undefined, files: unknown): string {
  return createHash("sha256").update(JSON.stringify([code ?? null, files ?? null])).digest("hex");
}

export function registerPlanBuildRoutes(router: Router): void {
  router.post("/:id/generate-fullstack", generateRateLimit, asyncHandler(async (req, res) => {
    const parsed = generateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
    }

    const { projectName, dataModel, prompt } = parsed.data;
    const projectId = String(req.params.id);

    const project = await storage.getProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const generatedFiles = generateFullStackProject(projectName, dataModel);
    const validation = validateGeneratedCode(generatedFiles);

    await storage.updateProject(projectId, {
      generatedFiles,
      dataModel,
      validation,
      lastPrompt: prompt || projectName,
    });

    const validationNote = validation.valid 
      ? "" 
      : ` Note: ${validation.warnings.length} warnings found during validation.`;
    await storage.addMessage(projectId, {
      role: "assistant",
      content: `I've generated a complete full-stack project with ${dataModel.entities.length} data entities.${validationNote} You can download the project files and preview the generated code.`,
    });

    const finalProject = await storage.getProject(projectId);
    res.json(finalProject);
  }));

  router.post("/:id/plan", asyncHandler(async (req, res) => {
    try {
      const { id } = req.params as { id: string };
      const { prompt, settings: baseSettings, plannerSettings } = req.body;

      const project = await storage.getProject(id);
      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }
      const startingPlanId = project.plan?.id;

      const rawSettings = baseSettings || plannerSettings;
      const parsedSettings = llmSettingsSchema.safeParse(rawSettings);
      if (parsedSettings.success) syncPerformanceProfileFromSettings(parsedSettings.data);
      const settings = parsedSettings.success ? parsedSettings.data : {
        endpoint: rawSettings?.endpoint || LLM.DEFAULT_ENDPOINT,
        model: rawSettings?.model || "",
        temperature: rawSettings?.temperature ?? LLM_DEFAULTS.temperature.planner,
        useDualModels: true,
        plannerModel: "",
        plannerTemperature: LLM_DEFAULTS.temperature.planner,
        builderModel: "",
        builderTemperature: LLM_DEFAULTS.temperature.builder,
        webSearchEnabled: false,
        serperApiKey: "",
        productionMode: true,
        performanceProfile: "balanced" as const,
      };

      const plannerConfig = getModelForPhase(settings, "planner");

      const { client: openai, isCloud } = getActiveLLMClient({
        endpoint: settings.endpoint,
        model: plannerConfig.model,
        temperature: plannerConfig.temperature,
      });

      const sse = createSSEConnection(req, res, "plan");
      const abortController = new AbortController();

      sse.onClose(() => {
        abortController.abort();
      });

      try {
        let planSystemPrompt = PLANNING_SYSTEM_PROMPT;
        try {
          const enhancement = await promptEnhancerService.enhance(id, prompt, PLANNING_SYSTEM_PROMPT);
          planSystemPrompt = enhancement.enhancedSystemPrompt;
        } catch (enhanceErr: unknown) {
          logger.error("[intelligence] Plan enhancement failed", { message: getErrorMessage(enhanceErr) });
        }
        planSystemPrompt += `\n\nAlso include a "productBrief" JSON object with arrays targetUsers, workflows, screens, dataNeeds, nonGoals and acceptanceOutcomes, and a states object with empty, loading, error, success strings. Only state user-confirmed facts if explicit in the request. Phrase inferred workflows, screens, data and UI states as proposals to confirm; do not invent integrations, permissions or persistence requirements. Omit uncertain fields rather than presenting guesses as facts. Keep outcomes user-observable.`;

        const stream = await openai.chat.completions.create({
          model: isCloud ? (plannerConfig.model || "gpt-4o-mini") : (plannerConfig.model || "local-model"),
          messages: [
            { role: "system", content: planSystemPrompt },
            { role: "user", content: buildPlanRequestUserPrompt(prompt) },
          ],
          temperature: plannerConfig.temperature,
          max_tokens: LLM_DEFAULTS.maxTokens.plan,
          stream: true,
        }, { signal: abortController.signal });

        const planChunks: string[] = [];

        for await (const chunk of stream) {
          if (!sse.isConnected()) break;
          
          const content = chunk.choices[0]?.delta?.content || "";
          if (content) {
            planChunks.push(content);
            sse.sendData({ type: "chunk", content });
          }
        }
        
        const planContent = planChunks.join("");

        let plan;
        try {
          const cleaned = planContent
            .replace(/```json\n?/g, "")
            .replace(/```\n?/g, "")
            .trim();
          plan = JSON.parse(cleaned);
        } catch (parseError) {
          plan = {
            summary: prompt,
            steps: [
              { id: "1", title: "Build application", description: prompt, type: "component" as const, status: "pending" as const }
            ],
          };
        }

         const fullPlan: Plan = {
          id: crypto.randomUUID(),
          summary: plan.summary || prompt,
          assumptions: plan.assumptions || [],
          architecture: plan.architecture || "",
          filePlan: plan.filePlan || [],
          dataModel: plan.dataModel,
          steps: (plan.steps || []).map((s: any, i: number) => ({
            id: s.id || String(i + 1),
            title: s.title || `Step ${i + 1}`,
            description: s.description || "",
            type: s.type || "component",
            status: "pending" as const,
          })),
          risks: plan.risks || [],
          status: "draft" as const,
          createdAt: Date.now(),
           brief: initialProductBrief({
             summary: plan.summary || prompt,
             steps: (plan.steps || []).map((s: any, i: number) => ({
               id: s.id || String(i + 1),
               title: s.title || `Step ${i + 1}`,
               description: s.description || "",
               type: s.type || "component",
               status: "pending",
             })),
             assumptions: plan.assumptions || [],
             filePlan: plan.filePlan,
             dataModel: plan.dataModel,
           }, prompt, plan.productBrief),
        };

         const saved = await storage.withProjectTransaction(id, async store => {
           const latest = await store.getProject(id);
           if (!latest || latest.plan?.id !== startingPlanId) return false;
           await store.updateProject(id, { plan: fullPlan, lastPrompt: prompt });
           return true;
         });
         if (!saved) {
           sse.sendData({ type: "error", error: "Plan changed while drafting. Reload before trying again." });
           sse.close();
           return;
         }

        sse.sendData({ type: "plan", plan: fullPlan });
        sse.sendData({ type: "done" });
        sse.close();

      } catch (error: unknown) {
        sse.sendData({ type: "error", error: getErrorMessage(error) });
        sse.close();
      }
    } catch (error: unknown) {
      logger.error("Plan error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      res.status(500).json({ error: getErrorMessage(error) });
    }
  }));

  router.put("/:id/plan/brief", asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string };
    const input = z.object({
      planId: z.string(),
      expectedVersion: z.number().int().positive(),
      brief: productBriefSchema.omit({ version: true }),
    }).safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "Invalid brief", details: input.error.errors });
    const result = await storage.withProjectTransaction(id, async store => {
      const project = await store.getProject(id);
      if (!project) return { status: 404, error: "Project not found" };
      const plan = project.plan;
      if (!plan || plan.id !== input.data.planId || !plan.brief || plan.brief.version !== input.data.expectedVersion) {
        return { status: 409, error: "Brief changed. Reload before saving." };
      }
      if (plan.status === "building") return { status: 409, error: "Cannot edit while building" };
      // IDs are server-owned: edits preserve existing IDs and new rows receive
      // new unique IDs, never recycled after a deletion.
      const known = new Map(plan.brief.criteria.map(c => [c.id, c]));
      const ids = new Set<string>();
      const criteria = input.data.brief.criteria.map(c => {
        const id = known.has(c.id) && !ids.has(c.id) ? c.id : crypto.randomUUID();
        ids.add(id);
        return { ...c, id, progress: "pending" as const };
      });
      const brief = { ...input.data.brief, criteria, version: plan.brief.version + 1 };
      if (briefDigest(brief) === briefDigest(plan.brief)) return { status: 200, plan };
      if ((plan.briefHistory?.length || 0) >= 100) {
        return { status: 409, error: "Brief history limit reached. Export this project before starting another revision." };
      }
      const updated: Plan = {
        ...plan, brief, status: "draft", approvedAt: undefined,
        approvedBriefVersion: undefined, approvedBriefDigest: undefined, buildRun: undefined,
        briefHistory: plan.approvedAt && plan.approvedBriefDigest
          ? [...(plan.briefHistory || []), {
            brief: plan.brief, approvedAt: plan.approvedAt,
            digest: plan.approvedBriefDigest, buildRun: plan.buildRun,
          }] : plan.briefHistory,
      };
      await store.updateProject(id, { plan: updated });
      return { status: 200, plan: updated };
    });
    if ("error" in result) return res.status(result.status).json({ error: result.error });
    res.json({ plan: result.plan });
  }));

  router.post("/:id/plan/approve", asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string };
    const result = await storage.withProjectTransaction(id, async store => {
      const project = await store.getProject(id);
      if (!project) return { status: 404, error: "Project not found" };
      if (!project.plan) return { status: 400, error: "No plan to approve" };
      const plan = project.plan;
      if (plan.brief && (req.body?.planId !== plan.id || req.body?.expectedVersion !== plan.brief.version)) {
        return { status: 409, error: "Brief changed. Reload before approving." };
      }
      if (plan.brief) {
        const error = validateBriefForApproval(plan.brief);
        if (error) return { status: 400, error };
      }
      if (plan.status !== "draft" && plan.status !== "failed") return { status: 409, error: "Only a draft or failed plan can be approved" };
      const approvedPlan: Plan = {
        ...plan, status: "approved", approvedAt: Date.now(),
        approvedBriefVersion: plan.brief?.version,
        approvedBriefDigest: plan.brief ? briefDigest(plan.brief) : undefined,
      };
      await store.updateProject(id, { plan: approvedPlan });
      return { status: 200, plan: approvedPlan };
    });
    if ("error" in result) return res.status(result.status).json({ error: result.error });
    res.json({ success: true, plan: result.plan });
  }));

  router.post("/:id/build", asyncHandler(async (req, res) => {
    try {
      const { id } = req.params as { id: string };
      const { builderSettings } = req.body;

      const project = await storage.getProject(id);
      if (!project) {
        return res.status(404).json({ error: "Project not found" });
      }

      if (!project.plan) {
        return res.status(400).json({ error: "No plan found. Create a plan first." });
      }

      if (project.plan.status !== "approved") {
        return res.status(400).json({ error: "Plan must be approved before building." });
      }
      const reliable = !!project.plan.brief;
      const startingCodeDigest = workingCodeDigest(project.generatedCode, project.generatedFiles);
      if (reliable && (req.body?.planId !== project.plan.id ||
          req.body?.briefVersion !== project.plan.brief?.version ||
          !hasCurrentBriefApproval(project.plan) ||
          req.body?.briefDigest !== project.plan.approvedBriefDigest)) {
        return res.status(409).json({ error: "Approved brief changed. Reload before building." });
      }

      const settings = builderSettings || {
        endpoint: LLM.DEFAULT_ENDPOINT,
        model: "",
        temperature: LLM_DEFAULTS.temperature.builder,
      };

      const { client: openai, isCloud } = getActiveLLMClient({
        endpoint: settings.endpoint,
        model: settings.model,
        temperature: settings.temperature,
      });

      const runId = crypto.randomUUID();
      const started = await storage.withProjectTransaction(id, async store => {
        const latest = await store.getProject(id);
        if (!latest?.plan || latest.plan.id !== project.plan!.id || latest.plan.status !== "approved" ||
            workingCodeDigest(latest.generatedCode, latest.generatedFiles) !== startingCodeDigest ||
            (reliable && (!hasCurrentBriefApproval(latest.plan) ||
              latest.plan.brief?.version !== req.body?.briefVersion ||
              latest.plan.approvedBriefDigest !== req.body?.briefDigest))) return false;
        await store.updateProject(id, {
          plan: {
            ...latest.plan, status: "building",
            buildRun: reliable ? {
              id: runId, briefVersion: latest.plan.brief!.version,
              briefDigest: latest.plan.approvedBriefDigest!, startedAt: Date.now(),
            } : undefined,
          },
        });
        return true;
      });
      if (!started) return res.status(409).json({ error: "Plan changed before build started. Reload and try again." });

      const sse = createSSEConnection(req, res, "build");
      const abortController = new AbortController();

      sse.onClose(() => {
        abortController.abort();
      });

      const buildPrompt = `Based on this implementation plan, generate a complete, working React application:

PLAN:
${JSON.stringify(project.plan, null, 2)}

${reliable ? `APPROVED PRODUCT BRIEF (version ${project.plan.brief!.version}):
${JSON.stringify(project.plan.brief, null, 2)}
Only implement approved scope; acceptance progress is pending until verified.` : ""}

ORIGINAL REQUEST: ${project.lastPrompt || project.plan.summary}

Generate complete, working code that implements this plan. Follow the file structure suggested in the plan.`;

      try {
        let buildSystemPrompt = codeSnippetRAGService.augmentSystemPrompt(SYSTEM_PROMPT, buildPrompt);
        try {
          const enhancement = await promptEnhancerService.enhance(id, buildPrompt, buildSystemPrompt);
          buildSystemPrompt = enhancement.enhancedSystemPrompt;

          await reviewLearningService.loadFromHistory(id);
          const reviewGuardrails = reviewLearningService.formatForPrompt(id);
          if (reviewGuardrails) {
            buildSystemPrompt += `\n\n## REVIEW-BASED GUARDRAILS\n${reviewGuardrails}`;
          }
        } catch (enhanceErr: unknown) {
          logger.error("[intelligence] Build enhancement failed", { message: getErrorMessage(enhanceErr) });
        }

        const stream = await openai.chat.completions.create({
          model: isCloud ? (settings.model || "gpt-4o-mini") : (settings.model || "local-model"),
          messages: [
            { role: "system", content: buildSystemPrompt },
            { role: "user", content: buildPrompt },
          ],
          temperature: settings.temperature || LLM_DEFAULTS.temperature.builder,
          max_tokens: LLM_DEFAULTS.maxTokens.fullStack,
          stream: true,
        }, { signal: abortController.signal });

        const codeChunks: string[] = [];

        for await (const chunk of stream) {
          if (!sse.isConnected()) break;
          
          const content = chunk.choices[0]?.delta?.content || "";
          if (content) {
            codeChunks.push(content);
            sse.sendData({ type: "chunk", content });
          }
        }
        if (abortController.signal.aborted || !sse.isConnected()) {
          await storage.withProjectTransaction(id, async store => {
            const latest = await store.getProject(id);
            if (latest?.plan?.id === project.plan!.id && latest.plan.status === "building" &&
                (!reliable || latest.plan.buildRun?.id === runId)) {
              await store.updateProject(id, { plan: { ...latest.plan, status: "failed" } });
            }
          });
          return;
        }
        
        const generatedCode = codeChunks.join("");

        const codeFromMarkdown = extractCodeFromLLMResponse(generatedCode);

        let { cleanedCode, limitations } = extractLLMLimitations(codeFromMarkdown);

        const qualityReport = await codeQualityPipelineService.analyzeAndFix(cleanedCode);
        if (qualityReport.totalIssuesFixed > 0) {
          cleanedCode = qualityReport.fixedCode;
          sse.sendData({ type: "status", message: `Auto-fixed ${qualityReport.totalIssuesFixed} issue(s) (quality: ${qualityReport.overallScore}/100)` });
        }

        const validation = validateGeneratedCode([{ path: "App.jsx", content: cleanedCode }]);

        const promoted = await storage.withProjectTransaction(id, async store => {
          const latest = await store.getProject(id);
          if (abortController.signal.aborted || !sse.isConnected() ||
              !latest?.plan || latest.plan.id !== project.plan!.id ||
              latest.plan.status !== "building" ||
              workingCodeDigest(latest.generatedCode, latest.generatedFiles) !== startingCodeDigest ||
              (reliable && (latest.plan.buildRun?.id !== runId || !hasCurrentBriefApproval(latest.plan)))) return false;
          await store.updateProject(id, {
            generatedCode: cleanedCode,
            validation,
            plan: { ...latest.plan, status: "completed" },
          });
          return true;
        });
        if (!promoted) {
          await storage.withProjectTransaction(id, async store => {
            const latest = await store.getProject(id);
            if (latest?.plan?.id === project.plan!.id && latest.plan.status === "building" &&
                (!reliable || latest.plan.buildRun?.id === runId)) {
              await store.updateProject(id, { plan: { ...latest.plan, status: "failed" } });
            }
          });
          sse.sendData({ type: "error", error: "Build is stale; working project was not overwritten." });
          sse.close();
          return;
        }

        let buildMessage = "Build completed! Your app is ready in the preview.";
        if (limitations.length > 0) {
          buildMessage += "\n\n**Note:** " + limitations.join(" ");
        }
        await storage.addMessage(id, {
          role: "assistant",
          content: buildMessage,
        });


        sse.sendData({ type: "code", code: cleanedCode });
        sse.sendData({ type: "validation", validation });

        try {
          const suggestions = smartSuggestionsService.analyze(cleanedCode, project.lastPrompt || project.plan.summary);
          if (suggestions.length > 0) {
            sse.sendData({
              type: "smart_suggestions",
              suggestions: suggestions.map(s => ({
                id: s.id,
                type: s.type,
                title: s.title,
                description: s.description,
                priority: s.priority,
                prompt: s.prompt,
              })),
            });
          }
        } catch (suggestErr: unknown) {
          logger.error("[intelligence] Build suggestions failed", { message: getErrorMessage(suggestErr) });
        }

        sse.sendData({ type: "done" });
        sse.close();

      } catch (error: unknown) {
        await storage.withProjectTransaction(id, async store => {
          const latest = await store.getProject(id);
          if (latest?.plan?.status === "building" && latest.plan.id === project.plan!.id &&
              (!reliable || latest.plan.buildRun?.id === runId)) {
            await store.updateProject(id, { plan: { ...latest.plan, status: "failed" } });
          }
        });
        sse.sendData({ type: "error", error: getErrorMessage(error) });
        sse.close();
      }
    } catch (error: unknown) {
      logger.error("Build error", {}, error instanceof Error ? error : new Error(getErrorMessage(error)));
      res.status(500).json({ error: getErrorMessage(error) });
    }
  }));

  router.get("/:id/plan", asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string };
    const project = await storage.getProject(id);
    
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json({ plan: project.plan || null });
  }));

  router.delete("/:id/plan", asyncHandler(async (req, res) => {
    const { id } = req.params as { id: string };
    const project = await storage.getProject(id);
    
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    await storage.updateProject(id, { plan: undefined });
    res.json({ success: true });
  }));
}
