import { Router } from "express";
import { createLLMClient } from "../llm-client";
import { createDreamTeamService } from "../services/dream-team.service";
import { CORE_DREAM_TEAM } from "@shared/schema";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import { LLM } from "../lib/constants";
import { safeParseJSON } from "../services/orchestrator/json-parser";
import { llmDiscussionMessagesSchema } from "../lib/llm-response-schemas";
import { DISCUSSION_SIMULATION_SYSTEM } from "../prompts/assistants";
import { buildDreamTeamDiscussionUser } from "../prompts/dream-team";
import { createSSEConnection } from "../lib/sse";
import { dreamTeamRateLimit } from "../middleware/rate-limiter";

const router = Router();

const dreamTeamDiscussionSchema = z.object({
  topic: z.string(),
  context: z.string(),
  personas: z.array(z.object({
    id: z.string(),
    name: z.string(),
    title: z.string(),
    focus: z.array(z.string()),
    personality: z.string(),
  })),
  discussionDepth: z.enum(["brief", "balanced", "thorough"]).default("balanced"),
  endpoint: z.string().optional(),
  temperature: z.number().optional(),
});

const generateBusinessCaseSchema = z.object({
  projectId: z.string(),
  userRequest: z.string(),
  context: z.string().optional(),
  endpoint: z.string(),
  model: z.string(),
  temperature: z.number().optional(),
});

const analyzeSpecialistsSchema = z.object({
  projectId: z.string(),
  endpoint: z.string(),
  model: z.string(),
  temperature: z.number().optional(),
});

router.get("/members", asyncHandler(async (req, res) => {
  res.json({
    core: CORE_DREAM_TEAM,
    description: "The core Dream Team members available for all projects",
  });
}));

router.get("/projects/:projectId/team", asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
  const model = (req.query.model as string) || "";
  
  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
  });
  
  const team = await service.getFullTeam(projectId);
  res.json(team);
}));

router.get("/projects/:projectId/activity", asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const limit = parseInt(req.query.limit as string) || 50;
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
  const model = (req.query.model as string) || "";
  
  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
  });
  
  const logs = await service.getActivityLog(projectId, limit);
  res.json({ logs });
}));

router.get("/projects/:projectId/business-case", asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
  const model = (req.query.model as string) || "";
  
  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
  });
  
  const businessCase = await service.getBusinessCase(projectId);
  res.json({ businessCase });
}));

router.get("/projects/:projectId/readme", asyncHandler(async (req, res) => {
  const projectId = req.params.projectId as string;
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
  const model = (req.query.model as string) || "";
  
  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
  });
  
  const readme = await service.getReadme(projectId);
  res.json({ readme });
}));

router.post("/business-case/generate", dreamTeamRateLimit, asyncHandler(async (req, res) => {
  const parsed = generateBusinessCaseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
  }

  const { projectId, userRequest, context, endpoint, model, temperature } = parsed.data;
  
  const sse = createSSEConnection(req, res, "business-case-generate");
  const abortController = new AbortController();

  sse.onClose(() => {
    abortController.abort();
  });

  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
    temperature,
  });

  try {
    const businessCase = await service.generateBusinessCase(
      projectId,
      userRequest,
      context,
      (chunk) => {
        if (sse.isConnected()) {
          sse.sendData({ type: "thinking", content: chunk });
        }
      },
      abortController.signal
    );

    if (sse.isConnected()) {
      sse.sendData({ type: "complete", businessCase });
      sse.sendData({ type: "done" });
    }
    sse.close();
  } catch (error: unknown) {
    if (sse.isConnected()) {
      sse.sendData({ type: "error", message: getErrorMessage(error) });
    }
    sse.close();
  }
}));

router.post("/specialists/analyze", dreamTeamRateLimit, asyncHandler(async (req, res) => {
  const parsed = analyzeSpecialistsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
  }

  const { projectId, endpoint, model, temperature } = parsed.data;
  
  const sse = createSSEConnection(req, res, "specialists-analyze");
  const abortController = new AbortController();

  sse.onClose(() => {
    abortController.abort();
  });

  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
    temperature,
  });

  try {
    const businessCase = await service.getBusinessCase(projectId);
    if (!businessCase) {
      sse.sendData({ type: "error", message: "No business case found for this project" });
      sse.close();
      return;
    }

    const specialists = await service.analyzeAndCreateSpecialists(
      projectId,
      businessCase,
      (chunk) => {
        if (sse.isConnected()) {
          sse.sendData({ type: "thinking", content: chunk });
        }
      },
      abortController.signal
    );

    if (sse.isConnected()) {
      sse.sendData({ type: "complete", specialists });
      sse.sendData({ type: "done" });
    }
    sse.close();
  } catch (error: unknown) {
    if (sse.isConnected()) {
      sse.sendData({ type: "error", message: getErrorMessage(error) });
    }
    sse.close();
  }
}));

router.post("/readme/generate", dreamTeamRateLimit, asyncHandler(async (req, res) => {
  const schema = z.object({
    projectId: z.string(),
    endpoint: z.string(),
    model: z.string(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
  }

  const { projectId, endpoint, model } = parsed.data;
  
  const sse = createSSEConnection(req, res, "readme-generate");
  const abortController = new AbortController();

  sse.onClose(() => {
    abortController.abort();
  });

  const service = createDreamTeamService({
    endpoint,
    reasoningModel: model,
  });

  try {
    const businessCase = await service.getBusinessCase(projectId);
    if (!businessCase) {
      sse.sendData({ type: "error", message: "No business case found" });
      sse.close();
      return;
    }

    const readme = await service.generateReadme(
      projectId,
      businessCase,
      (chunk) => {
        if (sse.isConnected()) {
          sse.sendData({ type: "thinking", content: chunk });
        }
      },
      abortController.signal
    );

    if (sse.isConnected()) {
      sse.sendData({ type: "complete", readme });
      sse.sendData({ type: "done" });
    }
    sse.close();
  } catch (error: unknown) {
    if (sse.isConnected()) {
      sse.sendData({ type: "error", message: getErrorMessage(error) });
    }
    sse.close();
  }
}));

router.post("/discuss", dreamTeamRateLimit, asyncHandler(async (req, res) => {
  const parsed = dreamTeamDiscussionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
  }

  const { topic, context, personas, discussionDepth, endpoint, temperature } = parsed.data;
  
  const depthConfig = {
    brief: { messagesPerPersona: 1, maxTokens: 1024 },
    balanced: { messagesPerPersona: 1, maxTokens: 2048 },
    thorough: { messagesPerPersona: 2, maxTokens: 4096 },
  };
  const config = depthConfig[discussionDepth];

  const personaDescriptions = personas.map(p => 
    `- ${p.name} (${p.title}): Focuses on ${p.focus.join(", ")}. ${p.personality}`
  ).join("\n");

  const systemPrompt = DISCUSSION_SIMULATION_SYSTEM(personaDescriptions, config.messagesPerPersona);

  const client = createLLMClient({ endpoint: endpoint || LLM.DEFAULT_ENDPOINT });
  
  const response = await client.chat.completions.create({
    model: "",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: buildDreamTeamDiscussionUser(topic, context) }
    ],
    temperature: temperature ?? 0.7,
    max_tokens: config.maxTokens,
  });

  const content = response.choices[0]?.message?.content || "[]";

  let messages: Array<{ personaId?: string; content: string; type: string; timestamp?: number }> = [];
  let recommendation = "";

  const parseResult = safeParseJSON(content, llmDiscussionMessagesSchema);
  if (parseResult.success && parseResult.data.length > 0) {
    messages = parseResult.data.map((m) => ({ ...m, type: m.type ?? "message" }));
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && (lastMsg.type === "suggestion" || lastMsg.content.toLowerCase().includes("recommend"))) {
      recommendation = lastMsg.content;
    }
  } else {
    messages = personas.map(p => ({
      personaId: p.id,
      content: `As ${p.title}, I think this needs careful consideration of ${p.focus[0]}.`,
      type: "opinion",
      timestamp: Date.now(),
    }));
    recommendation = "The team recommends proceeding with careful attention to all perspectives raised.";
  }

  messages = messages.map((m, i) => ({
    ...m,
    timestamp: Date.now() + (i * 1000),
  }));

  res.json({
    id: `discussion-${Date.now()}`,
    topic,
    context,
    messages,
    recommendation,
    status: "awaiting_input",
    createdAt: Date.now(),
  });
}));

export default router;
