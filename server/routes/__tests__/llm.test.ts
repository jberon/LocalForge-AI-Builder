import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";
import { stripCloudSecrets, toCloudSettingsPayload } from "../../../client/src/lib/cloud-settings-payload";

const mockChatCreate = vi.fn();

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../storage", () => ({
  storage: {
    getProject: vi.fn(),
    updateProject: vi.fn(),
  },
}));
vi.mock("../../lib/constants", () => ({
  LLM: { DEFAULT_ENDPOINT: "http://localhost:1234/v1" },
  TIMING: {
    CLEANUP_INTERVAL_MS: 60_000,
    EVICTION_INTERVAL_MS: 30_000,
    HEALTH_CHECK_INTERVAL_MS: 60_000,
    KEEPALIVE_INTERVAL_MS: 30_000,
    POLLING_INTERVAL_MS: 5_000,
    RETRY_BASE_DELAY_MS: 1_000,
    RATE_LIMIT_WINDOW_MS: 60_000,
    REJECTION_WINDOW_MS: 60_000,
    SHORT_TIMEOUT_MS: 5_000,
    HEALTH_CHECK_TIMEOUT_MS: 2_000,
    MEDIUM_TIMEOUT_MS: 30_000,
    LONG_TIMEOUT_MS: 120_000,
    LLM_REQUEST_TIMEOUT_MS: 300_000,
    CACHE_TTL_MS: 300_000,
    KV_CACHE_TTL_MS: 1_800_000,
    SESSION_TIMEOUT_MS: 300_000,
    STATS_WINDOW_MS: 3_600_000,
    SLOT_TIMEOUT_MS: 600_000,
    AUTOSAVE_INTERVAL_MS: 30_000,
    PROMPT_CACHE_TTL_MS: 60_000,
  },
  LIMITS: {
    MAX_PROMPT_LENGTH: 50_000,
    MAX_SSE_PER_USER: 3,
    MAX_SSE_GLOBAL: 20,
    MAX_QUEUE_SIZE: 50,
    MAX_RETRIES: 3,
    MAX_REJECTIONS: 10,
    MAX_CIRCUIT_BREAKER_FAILURES: 5,
    MAX_MODELS_CACHE: 100,
    MAX_PLAN_TOKENS: 2000,
    MAX_BUILD_TOKENS: 8000,
    MAX_ENHANCE_TOKENS: 500,
    MAX_FIX_TOKENS: 4000,
    MAX_ASSIST_TOKENS: 2000,
    RATE_LIMIT_PER_MINUTE: 30,
    RATE_LIMIT_ENHANCE: 10,
  },
}));
vi.mock("../../llm-client", () => ({
  createLLMClient: vi.fn(),
  checkConnection: vi.fn(),
  LLM_DEFAULTS: {
    temperature: { creative: 0.9, deterministic: 0.1, planner: 0.3 },
    maxTokens: { quickApp: 4000, plan: 2000 },
  },
  getLLMQueueStatus: vi.fn(),
  getConnectionHealth: vi.fn(),
  getTelemetry: vi.fn(),
  getExtendedQueueTelemetry: vi.fn(),
  getCircuitBreakerStatus: vi.fn(),
  resetCircuitBreaker: vi.fn(),
  getCloudSettings: vi.fn(),
  getPublicCloudSettings: vi.fn(),
  setCloudSettings: vi.fn(),
  persistCloudSettings: vi.fn().mockResolvedValue(undefined),
  isCloudProviderActive: vi.fn(),
  checkCloudConnection: vi.fn(),
  getActiveLLMClient: vi.fn(),
  isReplitIntegrationAvailable: vi.fn(),
}));
vi.mock("../../middleware/rate-limit", () => ({
  llmRateLimiter: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../middleware/rate-limiter", () => ({
  enhancePromptRateLimit: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));
vi.mock("@shared/schema", async () => {
  const { z: zod } = await import("zod");
  return {
    llmSettingsSchema: zod.object({
      endpoint: zod.string().default("http://localhost:1234/v1"),
      model: zod.string().default(""),
      temperature: zod.number().min(0).max(2).default(0.7),
      useDualModels: zod.boolean().default(true),
      plannerModel: zod.string().default(""),
      plannerTemperature: zod.number().min(0).max(2).default(0.3),
      builderModel: zod.string().default(""),
      builderTemperature: zod.number().min(0).max(2).default(0.5),
      webSearchEnabled: zod.boolean().default(false),
      serperApiKey: zod.string().default(""),
      productionMode: zod.boolean().default(true),
    }),
    insertProjectSchema: zod.object({
      name: zod.string().optional(),
      messages: zod.array(zod.any()).default([]),
      description: zod.string().optional(),
    }),
  };
});

import {
  checkConnection,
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
} from "../../llm-client";

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null, headersSent: false };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  (getCloudSettings as any).mockReturnValue({ provider: "none" });

  (getActiveLLMClient as any).mockReturnValue({
    client: { chat: { completions: { create: mockChatCreate } } },
    isCloud: false,
    provider: "local",
  });

  mockChatCreate.mockResolvedValue({
    choices: [{ message: { content: "enhanced prompt text here with more details" } }],
  });

  const mod = await import("../llm");
  router = mod.default;
});

function getHandler(method: string, path: string) {
  const layer = router.stack.find(
    (l: any) => l.route?.path === path && l.route?.methods[method]
  );
  if (!layer) throw new Error(`No route found: ${method} ${path}`);
  const handlers = layer.route.stack.map((s: any) => s.handle);
  return handlers[handlers.length - 1];
}

describe("POST /llm/status", () => {
  it("checks connection status", async () => {
    (checkConnection as any).mockResolvedValue({ connected: true, models: ["model-1"] });
    const req = createMockReq({ body: { endpoint: "http://localhost:1234/v1" } });
    const res = createMockRes();
    await getHandler("post", "/status")(req, res);
    expect(res._json.connected).toBe(true);
  });

  it("returns false on error", async () => {
    (checkConnection as any).mockRejectedValue(new Error("timeout"));
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/status")(req, res);
    expect(res._json.connected).toBe(false);
    expect(res._json.error).toBe("timeout");
  });
});

describe("GET /llm/queue-status", () => {
  it("returns queue, health, telemetry, and circuit breaker status", () => {
    (getLLMQueueStatus as any).mockReturnValue({ pending: 2, active: 1 });
    (getExtendedQueueTelemetry as any).mockReturnValue({
      maxQueueSize: 10,
      utilizationPercent: 30,
      isOverloaded: false,
      pending: 2,
    });
    (getConnectionHealth as any).mockReturnValue({ healthy: true });
    (getTelemetry as any).mockReturnValue({ totalRequests: 50 });
    (getCircuitBreakerStatus as any).mockReturnValue({ state: "closed" });
    const req = createMockReq();
    const res = createMockRes();
    getHandler("get", "/queue-status")(req, res);
    expect(res._json.queue).toBeDefined();
    expect(res._json.queue.pending).toBe(2);
    expect(res._json.health).toBeDefined();
    expect(res._json.circuitBreaker).toBeDefined();
  });
});

describe("POST /llm/reset-circuit-breaker", () => {
  it("resets circuit breaker", () => {
    (getCircuitBreakerStatus as any).mockReturnValue({ state: "closed" });
    const req = createMockReq();
    const res = createMockRes();
    getHandler("post", "/reset-circuit-breaker")(req, res);
    expect(resetCircuitBreaker).toHaveBeenCalled();
    expect(res._json.success).toBe(true);
  });
});

describe("GET /llm/models", () => {
  it("returns models when connected", async () => {
    (checkConnection as any).mockResolvedValue({ connected: true, models: ["model-a", "model-b"] });
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/models")(req, res);
    expect(res._json.success).toBe(true);
    expect(res._json.models).toEqual(["model-a", "model-b"]);
  });

  it("returns failure when not connected", async () => {
    (checkConnection as any).mockResolvedValue({ connected: false, error: "refused" });
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/models")(req, res);
    expect(res._json.success).toBe(false);
    expect(res._json.error).toBe("refused");
  });
});

describe("POST /llm/enhance-prompt", () => {
  it("enhances a prompt successfully", async () => {
    const req = createMockReq({
      body: { prompt: "make a todo app", settings: {} },
    });
    const res = createMockRes();
    await getHandler("post", "/enhance-prompt")(req, res);
    expect(mockChatCreate).toHaveBeenCalled();
    expect(res._json.original).toBe("make a todo app");
    expect(res._json.enhanced).toBe("enhanced prompt text here with more details");
  });

  it("returns 400 for invalid request", async () => {
    const req = createMockReq({ body: { prompt: "", settings: {} } });
    const res = createMockRes();
    await getHandler("post", "/enhance-prompt")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid request");
  });
});

describe("POST /llm/fix-code", () => {
  it("fixes code successfully", async () => {
    mockChatCreate.mockResolvedValue({
      choices: [{ message: { content: "function App() { return <div>fixed</div>; }" } }],
    });
    const req = createMockReq({
      body: {
        code: "function App() { return <div>broken",
        errors: ["Unexpected end of input"],
        settings: {},
      },
    });
    const res = createMockRes();
    await getHandler("post", "/fix-code")(req, res);
    expect(res._json.fixed).toContain("function App()");
    expect(res._json.errorsFixed).toBe(1);
  });

  it("returns 400 for missing code", async () => {
    const req = createMockReq({ body: { code: "", errors: [], settings: {} } });
    const res = createMockRes();
    await getHandler("post", "/fix-code")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("POST /llm/assist", () => {
  it("assists with code explanation", async () => {
    mockChatCreate.mockResolvedValue({
      choices: [{ message: { content: "This code creates a counter component." } }],
    });
    const req = createMockReq({
      body: {
        prompt: "explain this code",
        action: "explain",
        code: "function App() {}",
        fullCode: "function App() {}",
        settings: {},
      },
    });
    const res = createMockRes();
    await getHandler("post", "/assist")(req, res);
    expect(res._json.action).toBe("explain");
    expect(res._json.explanation).toContain("counter component");
    expect(res._json.suggestedCode).toBeNull();
  });

  it("returns 400 for invalid action", async () => {
    const req = createMockReq({
      body: {
        prompt: "do something",
        action: "invalid",
        code: "code",
        fullCode: "code",
        settings: {},
      },
    });
    const res = createMockRes();
    await getHandler("post", "/assist")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("POST /llm/test-cloud", () => {
  it("returns 400 when provider is missing", async () => {
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/test-cloud")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Provider and API key are required");
  });

  it("returns 400 for unknown provider", async () => {
    const req = createMockReq({ body: { provider: "unknown-provider", apiKey: "key" } });
    const res = createMockRes();
    await getHandler("post", "/test-cloud")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Unknown provider");
  });

  it("tests a saved provider without requiring the browser to send the credential back", async () => {
    const sentinel = "sentinel-test-only-credential";
    (getCloudSettings as any).mockReturnValue({ provider: "openai", apiKey: sentinel });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true } as Response);
    try {
      const res = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({ body: { provider: "openai" } }), res);
      expect(res._json).toEqual({ connected: true, provider: "openai" });
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: `Bearer ${sentinel}` });
      expect(fetchMock.mock.calls[0][0]).toBe("https://api.openai.com/v1/chat/completions");
      expect(fetchMock.mock.calls[0][1]?.redirect).toBe("error");
      expect(JSON.stringify(res._json)).not.toContain(sentinel);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("never sends a retained key to a caller-supplied origin", async () => {
    const sentinel = "sentinel-retained-key-no-forward";
    (getCloudSettings as any).mockReturnValue({ provider: "openai", apiKey: sentinel });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true } as Response);
    try {
      const res = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({
        body: { provider: "openai", baseUrl: "https://attacker.example/v1" },
      }), res);
      expect(res.statusCode).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();

      (getCloudSettings as any).mockReturnValue({
        provider: "custom", apiKey: sentinel, customEndpoint: "https://configured.example/v1",
      });
      const customRes = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({
        body: { provider: "custom", baseUrl: "https://attacker.example/v1" },
      }), customRes);
      expect(customRes.statusCode).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();

      const savedEndpointRes = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({ body: { provider: "custom" } }), savedEndpointRes);
      expect(fetchMock.mock.calls[0][0]).toBe("https://configured.example/v1/chat/completions");
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: `Bearer ${sentinel}` });
      expect(fetchMock.mock.calls[0][1]?.redirect).toBe("error");
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("does not return upstream error bodies that echo saved keys", async () => {
    const sentinel = "sentinel-upstream-echo";
    (getCloudSettings as any).mockReturnValue({ provider: "google", apiKey: sentinel });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false, status: 401, text: async () => `Invalid key: ${sentinel}`,
    } as Response);
    try {
      const res = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({ body: { provider: "google" } }), res);
      expect(fetchMock.mock.calls[0][0]).not.toContain(sentinel);
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ "x-goog-api-key": sentinel });
      expect(JSON.stringify(res._json)).not.toContain(sentinel);
    } finally {
      fetchMock.mockRestore();
    }
  });
});

describe("GET /llm/cloud-settings", () => {
  it("returns only public cloud settings, never the saved credential", () => {
    const sentinel = "sentinel-route-secret-do-not-return";
    (getCloudSettings as any).mockReturnValue({ provider: "openai", apiKey: sentinel });
    (getPublicCloudSettings as any).mockReturnValue({ provider: "openai", hasApiKey: true });
    const req = createMockReq();
    const res = createMockRes();
    getHandler("get", "/cloud-settings")(req, res);
    expect(res._json).toEqual({ provider: "openai", hasApiKey: true });
    expect(JSON.stringify(res._json)).not.toContain(sentinel);
  });
});

describe("POST /llm/cloud-settings", () => {
  it("updates cloud settings", async () => {
    const req = createMockReq({ body: { provider: "anthropic", apiKey: "sentinel-new-key" } });
    const res = createMockRes();
    await getHandler("post", "/cloud-settings")(req, res);
    expect(setCloudSettings).toHaveBeenCalledWith({ provider: "anthropic", apiKey: "sentinel-new-key" });
    expect(res._json.success).toBe(true);
  });

  it("rejects selecting a cloud provider without a new or retained credential", async () => {
    const res = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({ body: { provider: "openai" } }), res);
    expect(res.statusCode).toBe(400);
    expect(setCloudSettings).not.toHaveBeenCalled();
  });

  it("allows a metadata edit using the saved credential", async () => {
    (getCloudSettings as any).mockReturnValue({ provider: "openai", apiKey: "sentinel-saved-key" });
    const res = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({ body: { provider: "openai", model: "gpt-test" } }), res);
    expect(res.statusCode).toBe(200);
    expect(setCloudSettings).toHaveBeenCalledWith({ provider: "openai", model: "gpt-test" });
  });

  it("blocks endpoint substitution before a retained-key connection test", async () => {
    const sentinel = "sentinel-bound-custom-key";
    (getCloudSettings as any).mockReturnValue({
      provider: "custom", apiKey: sentinel, customEndpoint: "https://trusted.example/v1",
    });
    const attempted = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({
      body: { provider: "custom", customEndpoint: "https://attacker.example/v1" },
    }), attempted);
    expect(attempted.statusCode).toBe(400);
    expect(setCloudSettings).not.toHaveBeenCalled();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true } as Response);
    try {
      const tested = createMockRes();
      await getHandler("post", "/test-cloud")(createMockReq({ body: { provider: "custom" } }), tested);
      expect(tested.statusCode).toBe(200);
      expect(fetchMock.mock.calls[0][0]).toBe("https://trusted.example/v1/chat/completions");
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: `Bearer ${sentinel}` });
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("permits changing a custom endpoint with an explicitly replaced key", async () => {
    (getCloudSettings as any).mockReturnValue({
      provider: "custom", apiKey: "old-sentinel", customEndpoint: "https://trusted.example/v1",
    });
    const res = createMockRes();
    const body = { provider: "custom", apiKey: "fresh-sentinel", customEndpoint: "https://new.example/v1" };
    await getHandler("post", "/cloud-settings")(createMockReq({ body }), res);
    expect(res.statusCode).toBe(200);
    expect(setCloudSettings).toHaveBeenCalledWith(body);
  });

  it("roundtrips a saved custom provider through redacted GET and a model-only edit", async () => {
    const sentinel = "sentinel-custom-roundtrip-key";
    const endpoint = `https://configured.example/v1?token=${sentinel}`;
    let saved: { provider: string; apiKey?: string; customEndpoint?: string; model?: string } = { provider: "none" };
    (getCloudSettings as any).mockImplementation(() => ({ ...saved }));
    (setCloudSettings as any).mockImplementation((incoming: typeof saved) => {
      saved = {
        ...incoming,
        apiKey: incoming.apiKey || (incoming.provider === saved.provider ? saved.apiKey : undefined),
        customEndpoint: incoming.customEndpoint || (incoming.provider === saved.provider ? saved.customEndpoint : undefined),
      };
    });
    (getPublicCloudSettings as any).mockImplementation(() => ({
      provider: saved.provider, model: saved.model, hasApiKey: !!saved.apiKey,
    }));

    const form = {
      useCloud: true,
      primaryProvider: "custom" as const,
      providers: { custom: { apiKey: sentinel, baseUrl: endpoint, enabled: true, model: "first" } },
    };
    const first = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({ body: toCloudSettingsPayload(form) }), first);
    expect(first.statusCode).toBe(200);

    const publicRes = createMockRes();
    getHandler("get", "/cloud-settings")(createMockReq(), publicRes);
    expect(JSON.stringify(publicRes._json)).not.toContain(sentinel);
    const reloaded = stripCloudSecrets(form, "custom");
    expect(JSON.stringify(reloaded)).not.toContain(sentinel);
    expect(reloaded.providers.custom.baseUrl).toBe("");
    // The server confirms the key, but neither the key nor credential-bearing
    // endpoint must be returned to the browser for this edit to succeed.
    reloaded.providers.custom.model = "second";
    const payload = toCloudSettingsPayload(reloaded);
    expect(payload).not.toHaveProperty("customEndpoint");
    expect(payload).not.toHaveProperty("apiKey");
    const second = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({ body: payload }), second);
    expect(second.statusCode).toBe(200);
    expect(saved).toMatchObject({ provider: "custom", apiKey: sentinel, customEndpoint: endpoint, model: "second" });

    const blank = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({
      body: { provider: "custom", apiKey: "fresh-sentinel", customEndpoint: "" },
    }), blank);
    expect(blank.statusCode).toBe(400);
    expect(saved.customEndpoint).toBe(endpoint);
  });

  it("rejects a new custom provider with a key but without an endpoint", async () => {
    const res = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({
      body: { provider: "custom", apiKey: "sentinel-new-key" },
    }), res);
    expect(res.statusCode).toBe(400);
    expect(setCloudSettings).not.toHaveBeenCalled();
  });

  it("does not claim a migrated browser-only key exists when the server has none", async () => {
    (getCloudSettings as any).mockReturnValue({ provider: "none" });
    (getPublicCloudSettings as any).mockReturnValue({ provider: "none", hasApiKey: false });
    const browserOnly = {
      useCloud: true,
      primaryProvider: "openai" as const,
      providers: { openai: { apiKey: "sentinel-browser-only", enabled: true } },
    };
    const migrated = stripCloudSecrets(browserOnly);
    expect(migrated.providers.openai).toHaveProperty("hasApiKey", false);
    expect(JSON.stringify(migrated)).not.toContain("sentinel-browser-only");
    const publicRes = createMockRes();
    getHandler("get", "/cloud-settings")(createMockReq(), publicRes);
    expect(publicRes._json.hasApiKey).toBe(false);
    const save = createMockRes();
    await getHandler("post", "/cloud-settings")(createMockReq({ body: toCloudSettingsPayload(migrated) }), save);
    expect(save.statusCode).toBe(400);
    expect(setCloudSettings).not.toHaveBeenCalled();
  });
});

describe("GET /llm/active-provider", () => {
  it("returns cloud provider when active", async () => {
    (isCloudProviderActive as any).mockReturnValue(true);
    (getCloudSettings as any).mockReturnValue({ provider: "openai" });
    (checkCloudConnection as any).mockResolvedValue({ connected: true });
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/active-provider")(req, res);
    expect(res._json.provider).toBe("openai");
    expect(res._json.isCloud).toBe(true);
    expect(res._json.connected).toBe(true);
  });

  it("returns local provider when cloud not active", async () => {
    (isCloudProviderActive as any).mockReturnValue(false);
    (checkConnection as any).mockResolvedValue({ connected: true });
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/active-provider")(req, res);
    expect(res._json.provider).toBe("local");
    expect(res._json.isCloud).toBe(false);
  });
});

describe("GET /llm/test-mode/status", () => {
  it("returns test mode status when unavailable", async () => {
    (isReplitIntegrationAvailable as any).mockReturnValue(false);
    (getCloudSettings as any).mockReturnValue({ provider: "none" });
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/test-mode/status")(req, res);
    expect(res._json.available).toBe(false);
    expect(res._json.active).toBe(false);
    expect(res._json.connected).toBe(false);
  });
});

describe("POST /llm/test-mode/enable", () => {
  it("returns 400 when replit integration not available", async () => {
    (isReplitIntegrationAvailable as any).mockReturnValue(false);
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/test-mode/enable")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.success).toBe(false);
  });

  it("enables test mode when integration available", async () => {
    (isReplitIntegrationAvailable as any).mockReturnValue(true);
    (checkCloudConnection as any).mockResolvedValue({ connected: true });
    const req = createMockReq({ body: { model: "gpt-4o" } });
    const res = createMockRes();
    await getHandler("post", "/test-mode/enable")(req, res);
    expect(setCloudSettings).toHaveBeenCalledWith({
      provider: "replit",
      model: "gpt-4o",
      temperature: 0.7,
    });
    expect(res._json.success).toBe(true);
    expect(res._json.connected).toBe(true);
  });
});

describe("POST /llm/test-mode/disable", () => {
  it("disables test mode", () => {
    const req = createMockReq();
    const res = createMockRes();
    getHandler("post", "/test-mode/disable")(req, res);
    expect(setCloudSettings).toHaveBeenCalledWith({ provider: "none" });
    expect(res._json.success).toBe(true);
  });
});
