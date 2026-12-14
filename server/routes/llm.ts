import { Router } from "express";
import { storage } from "../storage";
import { LLM } from "../lib/constants";
import { ASSIST_PROMPTS } from "../prompts/assistants";
import { buildPromptPolishSystem } from "../prompts/generation";
import { 
  createLLMClient, 
  checkConnection, 
  LLM_DEFAULTS, 
  getLLMQueueStatus, 
  getConnectionHealth, 
  getTelemetry, 
  getExtendedQueueTelemetry,
  getCircuitBreakerStatus,
  resetCircuitBreaker,
  getCloudSettings,
  getPublicCloudSettings,
  setCloudSettings,
  isCloudProviderActive,
  checkCloudConnection,
  getActiveLLMClient,
  isReplitIntegrationAvailable,
  persistCloudSettings,
} from "../llm-client";
import { getVisitorContext, isPublicDemo } from "../lib/public-demo";
import { publicEndpointError } from "../lib/ssrf-guard";
import { llmSettingsSchema } from "@shared/schema";
import { z } from "zod";
import { llmRateLimiter } from "../middleware/rate-limit";
import { enhancePromptRateLimit } from "../middleware/rate-limiter";
import logger from "../lib/logger";
import {
  PERFORMANCE_PROFILES,
  type PerformanceProfile,
  getPerformanceProfileConfig,
  applyPerformanceProfile,
  getActivePerformanceProfile,
  setActivePerformanceProfile,
  getRecommendedPerformanceProfile,
} from "../lib/m4-pro-config";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import {
  detectedHardware,
  detectedChip,
  M4_PRO_OPTIMIZED,
  getOptimalConfig,
  getRecommendedModels,
  matchLoadedModels,
  MODEL_CATALOG,
  getMemoryPressure,
} from "../lib/m4-pro-config";
import {
  CODE_GENERATION_SYSTEM as SYSTEM_PROMPT,
  PROMPT_ENHANCEMENT_SYSTEM,
  ERROR_FIX_SYSTEM,
  REFINEMENT_SYSTEM,
  buildErrorFixUserPrompt,
} from "../prompts/generation";

const router = Router();

router.post("/status", asyncHandler(async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (isPublicDemo()) {
      // Visitors may only check their own public endpoint, never the server's
      // loopback, private network, link-local or metadata addresses.
      if (typeof endpoint !== "string" || !endpoint.trim()) {
        return res.status(400).json({ connected: false, error: "Enter a public model endpoint or add your own API key in Settings." });
      }
      const blocked = publicEndpointError(endpoint);
      if (blocked) {
        return res.status(400).json({ connected: false, error: blocked, code: "SSRF_BLOCKED" });
      }
    }
    const result = await checkConnection(endpoint || LLM.DEFAULT_ENDPOINT);
    res.json(result);
  } catch (error: unknown) {
    res.json({ 
      connected: false, 
      error: getErrorMessage(error) 
    });
  }
}));

router.get("/queue-status", asyncHandler(async (_req, res) => {
  const extendedQueue = getExtendedQueueTelemetry();
  res.json({
    queue: {
      ...getLLMQueueStatus(),
      maxQueueSize: extendedQueue.maxQueueSize,
      utilizationPercent: extendedQueue.utilizationPercent,
      isOverloaded: extendedQueue.isOverloaded,
      isFull: extendedQueue.pending >= extendedQueue.maxQueueSize,
    },
    health: getConnectionHealth(),
    telemetry: getTelemetry(),
    circuitBreaker: getCircuitBreakerStatus(),
  });
}));

router.post("/reset-circuit-breaker", asyncHandler(async (_req, res) => {
  resetCircuitBreaker();
  res.json({ 
    success: true, 
    message: "Circuit breaker reset",
    status: getCircuitBreakerStatus(),
  });
}));

router.get("/models", asyncHandler(async (req, res) => {
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
  if (isPublicDemo()) {
    const blocked = publicEndpointError(endpoint);
    if (blocked) return res.status(400).json({ success: false, error: blocked, code: "SSRF_BLOCKED", endpoint });
  }
  const result = await checkConnection(endpoint);
  
  if (result.connected && result.models) {
    res.json({ 
      success: true,
      models: result.models,
      endpoint,
    });
  } else {
    res.json({ 
      success: false,
      error: result.error || "No models available",
      endpoint,
    });
  }
}));

router.get("/hardware", asyncHandler(async (_req, res) => {
  const optimalConfig = getOptimalConfig();
  const { planner, builder, alternatives } = getRecommendedModels();

  res.json({
    detected: {
      ...detectedHardware,
      chip: detectedChip,
    },
    config: {
      hardware: optimalConfig.hardware,
      lmStudio: optimalConfig.lmStudio,
      memory: optimalConfig.memory,
    },
    recommended: {
      planner: {
        model: planner,
        temperature: optimalConfig.recommended.plannerTemperature,
        contextLength: optimalConfig.recommended.plannerContextLength,
      },
      builder: {
        model: builder,
        temperature: optimalConfig.recommended.builderTemperature,
        contextLength: optimalConfig.recommended.builderContextLength,
      },
      alternatives,
    },
    catalog: MODEL_CATALOG,
  });
}));

router.get("/models/recommend", asyncHandler(async (req, res) => {
  const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;

  let loadedModelIds: string[] = [];
  try {
    const result = await checkConnection(endpoint);
    if (result.connected && result.models) {
      loadedModelIds = result.models;
    }
  } catch {
    // LM Studio may not be running
  }

  const { planner, builder, alternatives } = getRecommendedModels();
  const matches = matchLoadedModels(loadedModelIds);

  res.json({
    loadedModels: loadedModelIds,
    recommended: { planner, builder, alternatives },
    matches: {
      plannerMatch: matches.plannerMatch,
      builderMatch: matches.builderMatch,
      allMatches: matches.allMatches,
    },
    hardwareSummary: {
      totalMemoryGB: detectedHardware.totalMemoryGB,
      freeMemoryGB: detectedHardware.freeMemoryGB,
      isAppleSilicon: detectedHardware.isAppleSilicon,
      chip: detectedChip?.chip || null,
      gpuCores: detectedChip?.gpuCores || M4_PRO_OPTIMIZED.hardware.gpuCores,
    },
  });
}));

router.get("/memory-pressure", asyncHandler(async (_req, res) => {
  const pressure = getMemoryPressure();
  res.json(pressure);
}));

router.get("/performance-profiles", asyncHandler(async (_req, res) => {
  const previewBase = getOptimalConfig(undefined, { skipActiveProfile: true });
  res.json({
    active: getActivePerformanceProfile(),
    recommended: getRecommendedPerformanceProfile(),
    profiles: Object.entries(PERFORMANCE_PROFILES).map(([key, config]) => {
      const applied = applyPerformanceProfile(previewBase, key as PerformanceProfile);
      return {
        id: key,
        ...config,
        preview: {
          contextLength: applied.lmStudio.contextLength,
          batchSize: applied.lmStudio.batchSize,
          threads: applied.lmStudio.threads,
          gpuOffloadPercent: applied.lmStudio.gpuOffloadPercent,
          maxConcurrentRequests: applied.connection.maxConcurrentRequests,
          maxParallelTasks: applied.performance.maxParallelTasks,
          qualityBoostEnabled: applied.qualityBoost.enabled,
          cacheMaxSizeMB: applied.performance.cacheMaxSizeMB,
          llmPoolSizeMB: applied.memory.llmPoolSizeMB,
        },
      };
    }),
  });
}));

router.post("/performance-profiles/apply", asyncHandler(async (req, res) => {
  const schema = z.object({ profile: z.enum(["efficiency", "balanced", "performance"]) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid profile", details: parsed.error.issues });
  }

  const profile = parsed.data.profile as PerformanceProfile;
  setActivePerformanceProfile(profile);
  const profileConfig = getPerformanceProfileConfig(profile);
  const applied = getOptimalConfig();

  res.json({
    profile,
    active: getActivePerformanceProfile(),
    config: profileConfig,
    applied: {
      contextLength: applied.lmStudio.contextLength,
      batchSize: applied.lmStudio.batchSize,
      threads: applied.lmStudio.threads,
      gpuOffloadPercent: applied.lmStudio.gpuOffloadPercent,
      gpuLayers: applied.lmStudio.gpuLayers,
      maxConcurrentRequests: applied.connection.maxConcurrentRequests,
      maxParallelTasks: applied.performance.maxParallelTasks,
      qualityBoostEnabled: applied.qualityBoost.enabled,
      cacheMaxSizeMB: applied.performance.cacheMaxSizeMB,
      llmPoolSizeMB: applied.memory.llmPoolSizeMB,
      contextReservedMB: applied.memory.contextReservedMB,
    },
  });
}));

const enhancePromptSchema = z.object({
  prompt: z.string().min(1),
  settings: llmSettingsSchema,
});

router.post("/enhance-prompt", enhancePromptRateLimit, asyncHandler(async (req, res) => {
  const parsed = enhancePromptSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { prompt, settings } = parsed.data;

  const { client: openai, isCloud, provider } = getActiveLLMClient({
    endpoint: settings.endpoint,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.creative,
  });

  const response = await openai.chat.completions.create({
    model: isCloud ? (settings.model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: PROMPT_ENHANCEMENT_SYSTEM },
      { role: "user", content: prompt },
    ],
    temperature: LLM_DEFAULTS.temperature.creative,
    max_tokens: 500,
  });

  const enhancedPrompt = response.choices[0]?.message?.content?.trim() || prompt;
  res.json({ 
    original: prompt, 
    enhanced: enhancedPrompt,
    improvement: enhancedPrompt.length > prompt.length * 1.5 
  });
}));

const polishPromptSchema = z.object({
  prompt: z.string().min(1),
  weakDimensions: z.array(z.enum(["concise", "logical", "explicit", "adaptive", "reflective"])),
  settings: llmSettingsSchema,
});

router.post("/polish-prompt", enhancePromptRateLimit, asyncHandler(async (req, res) => {
  const parsed = polishPromptSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { prompt, weakDimensions, settings } = parsed.data;

  const { client: openai, isCloud } = getActiveLLMClient({
    endpoint: settings.endpoint,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.creative,
  });

  const systemPrompt = buildPromptPolishSystem(weakDimensions);

  const response = await openai.chat.completions.create({
    model: isCloud ? (settings.model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: prompt },
    ],
    temperature: LLM_DEFAULTS.temperature.creative,
    max_tokens: 600,
  });

  const polished = response.choices[0]?.message?.content?.trim() || prompt;
  res.json({ original: prompt, polished });
}));

const fixCodeSchema = z.object({
  code: z.string().min(1),
  errors: z.array(z.string()),
  settings: llmSettingsSchema,
});

router.post("/fix-code", llmRateLimiter, asyncHandler(async (req, res) => {
  const parsed = fixCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { code, errors, settings } = parsed.data;

  const { client: openai, isCloud, provider } = getActiveLLMClient({
    endpoint: settings.endpoint,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.deterministic,
  });

  const response = await openai.chat.completions.create({
    model: isCloud ? (settings.model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: ERROR_FIX_SYSTEM },
      { role: "user", content: buildErrorFixUserPrompt(code, errors) },
    ],
    temperature: LLM_DEFAULTS.temperature.deterministic,
    max_tokens: LLM_DEFAULTS.maxTokens.quickApp,
  });

  let fixedCode = response.choices[0]?.message?.content?.trim() || code;
  
  fixedCode = fixedCode
    .replace(/^```(?:jsx?|javascript|typescript|tsx)?\n?/gm, "")
    .replace(/```$/gm, "")
    .trim();

  res.json({ 
    original: code,
    fixed: fixedCode,
    errorsFixed: errors.length 
  });
}));

const assistCodeSchema = z.object({
  prompt: z.string().min(1),
  action: z.enum(["explain", "fix", "improve"]),
  code: z.string().min(1),
  fullCode: z.string(),
  settings: llmSettingsSchema,
});

router.post("/assist", llmRateLimiter, asyncHandler(async (req, res) => {
  const parsed = assistCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.issues });
  }

  const { prompt, action, code, settings } = parsed.data;

  const { client: openai, isCloud } = getActiveLLMClient({
    endpoint: settings.endpoint,
    model: settings.model,
    temperature: LLM_DEFAULTS.temperature.planner,
  });

  const response = await openai.chat.completions.create({
    model: isCloud ? (settings.model || "gpt-4o-mini") : (settings.model || "local-model"),
    messages: [
      { role: "system", content: ASSIST_PROMPTS[action] },
      { role: "user", content: prompt },
    ],
    temperature: LLM_DEFAULTS.temperature.planner,
    max_tokens: LLM_DEFAULTS.maxTokens.plan,
  });

  const content = response.choices[0]?.message?.content?.trim() || "";

  const codeMatch = content.match(/```(?:jsx?|javascript|typescript|tsx)?\n?([\s\S]*?)```/);
  const suggestedCode = codeMatch ? codeMatch[1].trim() : null;

  const explanation = content.replace(/```(?:jsx?|javascript|typescript|tsx)?\n?[\s\S]*?```/g, "").trim();

  res.json({
    action,
    result: content,
    explanation: explanation || content,
    suggestedCode: action !== "explain" ? suggestedCode : null,
  });
}));

router.post("/test-cloud", asyncHandler(async (req, res) => {
  const { provider, baseUrl, model } = req.body;
  const savedSettings = getCloudSettings();
  const usesSavedKey = !req.body.apiKey && provider === savedSettings.provider && !!savedSettings.apiKey;
  const apiKey = req.body.apiKey || (usesSavedKey ? savedSettings.apiKey : undefined);
  
  if (!provider || !apiKey) {
    return res.status(400).json({ error: "Provider and API key are required" });
  }

  // Never send a retained key to an endpoint supplied by this request.
  // Custom providers must use the endpoint previously saved with the key.
  const savedEndpoints: Record<string, string> = {
    openai: "https://api.openai.com/v1",
    anthropic: "https://api.anthropic.com/v1",
    google: "https://generativelanguage.googleapis.com/v1beta",
    groq: "https://api.groq.com/openai/v1",
    together: "https://api.together.xyz/v1",
  };
  const trustedBaseUrl = provider === "custom" ? savedSettings.customEndpoint : savedEndpoints[provider];
  if (usesSavedKey && (!trustedBaseUrl || (baseUrl && baseUrl !== trustedBaseUrl))) {
    return res.status(400).json({ error: "Saved credentials can only be tested against their configured endpoint" });
  }
  let testUrl = usesSavedKey ? trustedBaseUrl : baseUrl;
  let headers: Record<string, string> = {};
  let testBody: Record<string, unknown> = {};

  switch (provider) {
    case "openai":
      testUrl = testUrl || "https://api.openai.com/v1";
      headers = {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      };
      testBody = {
        model: model || "gpt-4o-mini",
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 5,
      };
      break;
      
    case "anthropic":
      testUrl = testUrl || "https://api.anthropic.com/v1";
      headers = {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      };
      testBody = {
        model: model || "claude-3-haiku-20240307",
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 5,
      };
      break;
      
    case "google":
      testUrl = `${testUrl || "https://generativelanguage.googleapis.com/v1beta"}/models/${model || "gemini-pro"}:generateContent`;
      headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
      testBody = {
        contents: [{ parts: [{ text: "Hi" }] }],
        generationConfig: { maxOutputTokens: 5 },
      };
      break;
      
    case "groq":
    case "together":
    case "custom":
      testUrl = testUrl || (provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.together.xyz/v1");
      headers = {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      };
      testBody = {
        model: model || (provider === "groq" ? "llama-3.1-8b-instant" : "meta-llama/Llama-3-8b-chat-hf"),
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 5,
      };
      break;
      
    default:
      return res.status(400).json({ error: "Unknown provider" });
  }

  let endpoint: string;
  if (provider === "google") {
    endpoint = testUrl;
  } else if (provider === "anthropic") {
    endpoint = `${testUrl}/messages`;
  } else {
    endpoint = `${testUrl}/chat/completions`;
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(testBody),
    redirect: "error",
  });

  if (response.ok) {
    logger.info("Cloud LLM connection test successful", { provider });
    res.json({ connected: true, provider });
  } else {
    // Upstream errors may echo a bearer header or a key-bearing Google URL.
    logger.warn("Cloud LLM connection test failed", { provider, status: response.status });
    res.status(400).json({ connected: false, error: `Provider connection failed (${response.status})` });
  }
}));

router.get("/cloud-settings", asyncHandler(async (_req, res) => {
  res.json(getPublicCloudSettings());
}));

router.post("/cloud-settings", asyncHandler(async (req, res) => {
  if (!["none", "replit", "openai", "anthropic", "google", "groq", "together", "custom"].includes(req.body?.provider)) {
    return res.status(400).json({ error: "Invalid cloud provider" });
  }
  if (req.body.apiKey != null && typeof req.body.apiKey !== "string") {
    return res.status(400).json({ error: "Invalid API key" });
  }
  if (req.body.customEndpoint !== undefined && typeof req.body.customEndpoint !== "string") {
    return res.status(400).json({ error: "Invalid custom endpoint" });
  }
  const existing = getCloudSettings();
  const sameProvider = existing.provider === req.body.provider;
  const newKey = typeof req.body.apiKey === "string" && !!req.body.apiKey && req.body.apiKey !== "********";
  if (req.body.provider === "custom" && req.body.customEndpoint !== undefined && !req.body.customEndpoint.trim()) {
    return res.status(400).json({ error: "A non-empty custom endpoint is required" });
  }
  if (sameProvider && req.body.provider === "custom"
    && req.body.customEndpoint !== undefined && req.body.customEndpoint !== existing.customEndpoint && !newKey) {
    return res.status(400).json({ error: "A new API key is required when changing a custom endpoint" });
  }
  if (req.body.provider !== "none" && req.body.provider !== "replit" && !newKey && !(sameProvider && existing.apiKey)) {
    return res.status(400).json({ error: "An API key is required for the selected cloud provider" });
  }
  if (req.body.provider === "custom" && !req.body.customEndpoint && !(sameProvider && existing.customEndpoint)) {
    return res.status(400).json({ error: "A custom endpoint is required" });
  }
  if (isPublicDemo() && req.body.provider === "custom" && typeof req.body.customEndpoint === "string" && req.body.customEndpoint.trim()) {
    const blocked = publicEndpointError(req.body.customEndpoint.trim());
    if (blocked) return res.status(400).json({ error: blocked, code: "SSRF_BLOCKED" });
  }
  if (req.body.provider === "replit" && !isReplitIntegrationAvailable()) {
    return res.status(400).json({ error: "Built-in test AI is not available here. Connect your own model endpoint or API key." });
  }
  setCloudSettings(req.body);
  await persistCloudSettings();
  logger.info("Cloud LLM settings updated", { provider: req.body.provider });
  res.json({ success: true });
}));

router.get("/active-provider", asyncHandler(async (_req, res) => {
  const cloudActive = isCloudProviderActive();
  const settings = getCloudSettings();
  
  if (cloudActive) {
    const cloudStatus = await checkCloudConnection();
    res.json({
      provider: settings.provider,
      isCloud: true,
      connected: cloudStatus.connected,
      error: cloudStatus.error,
    });
  } else {
    const localStatus = await checkConnection(LLM.DEFAULT_ENDPOINT);
    res.json({
      provider: "local",
      isCloud: false,
      connected: localStatus.connected,
      error: localStatus.error,
    });
  }
}));

let testModeStatusCache: { data: unknown; expiresAt: number } | null = null;
const TEST_MODE_CACHE_TTL_MS = 2000;

router.get("/test-mode/status", asyncHandler(async (_req, res) => {
  const now = Date.now();
  // The cache holds the operator's status; visitors always get their own.
  const cacheable = !getVisitorContext();
  if (cacheable && testModeStatusCache && now < testModeStatusCache.expiresAt) {
    return res.json(testModeStatusCache.data);
  }

  const available = isReplitIntegrationAvailable();
  const settings = getCloudSettings();
  const isActive = settings.provider === "replit";
  
  let connected = false;
  let error: string | undefined;
  
  if (isActive && available) {
    const cloudStatus = await checkCloudConnection();
    connected = cloudStatus.connected;
    error = cloudStatus.error;
  }
  
  const responseData = {
    available,
    active: isActive,
    connected,
    error,
    model: isActive ? (settings.model || "gpt-4o-mini") : null,
  };

  if (cacheable) testModeStatusCache = { data: responseData, expiresAt: now + TEST_MODE_CACHE_TTL_MS };
  res.json(responseData);
}));

router.post("/test-mode/enable", asyncHandler(async (req, res) => {
  if (!isReplitIntegrationAvailable()) {
    return res.status(400).json({ 
      success: false, 
      error: "Replit AI Integrations not available. Please configure the integration first." 
    });
  }
  
  const model = req.body?.model || "gpt-4o-mini";
  
  setCloudSettings({
    provider: "replit",
    model,
    temperature: 0.7,
  });
  testModeStatusCache = null;
  
  logger.info("Test mode enabled", { model });
  
  const cloudStatus = await checkCloudConnection();
  
  res.json({ 
    success: true, 
    provider: "replit",
    model,
    connected: cloudStatus.connected,
    error: cloudStatus.error,
    message: cloudStatus.connected 
      ? "Test mode enabled! Using Replit AI Integrations (OpenAI)." 
      : "Test mode enabled but connection failed.",
  });
}));

router.post("/test-mode/disable", (_req, res) => {
  setCloudSettings({ provider: "none" });
  testModeStatusCache = null;
  logger.info("Test mode disabled, reverting to local LLM");
  res.json({ 
    success: true, 
    message: "Test mode disabled. Reverted to local LLM (LM Studio).",
  });
});

export default router;
