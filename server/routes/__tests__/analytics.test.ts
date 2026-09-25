import { describe, it, expect, vi, beforeEach } from "vitest";

const mockAnalyticsStorage = {
  trackEvent: vi.fn(),
  getEvents: vi.fn(),
  submitFeedback: vi.fn(),
  getFeedbacks: vi.fn(),
  getOverview: vi.fn(),
  getActiveInsights: vi.fn(),
  getPositiveFeedbacks: vi.fn(),
  saveInsight: vi.fn(),
};

const mockStorage = {
  getProjects: vi.fn(),
  getProjectSummaries: vi.fn(),
  getProject: vi.fn(),
};

const mockCreate = vi.fn();
const mockCreateLLMClient = vi.fn((a0: any, a1: any, a2: any) => ({
  chat: { completions: { create: mockCreate } },
}));

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../storage", () => ({ storage: mockStorage }));
vi.mock("../../analytics-storage", () => ({ analyticsStorage: mockAnalyticsStorage }));
vi.mock("../../llm-client", () => ({
  createLLMClient: ((arg0: any, arg1: any, arg2: any) => mockCreateLLMClient(arg0, arg1, arg2)) as any,
  getActiveLLMClient: ((arg0: any) => ({ client: mockCreateLLMClient(arg0, undefined, undefined), isCloud: false })) as any,
  getCloudSettings: (() => ({ provider: "none", model: "gpt-4o-mini", temperature: 0.7 })) as any,
  LLM_DEFAULTS: { temperature: { builder: 0.3, planner: 0.2 } },
}));
vi.mock("../../lib/constants", () => ({
  LLM: { DEFAULT_ENDPOINT: "http://localhost:1234/v1" },
}));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null, _headers: {} as Record<string, string> };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  res.setHeader = vi.fn((k: string, v: string) => { res._headers[k] = v; return res; });
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("../analytics");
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

describe("POST /events", () => {
  it("tracks a valid event", async () => {
    const event = { id: "e1", type: "generation_started", timestamp: Date.now() };
    mockAnalyticsStorage.trackEvent.mockResolvedValue(event);
    const req = createMockReq({ body: { type: "generation_started" } });
    const res = createMockRes();
    await getHandler("post", "/events")(req, res);
    expect(mockAnalyticsStorage.trackEvent).toHaveBeenCalledWith("generation_started", undefined, undefined);
    expect(res._json).toEqual(event);
  });

  it("tracks event with projectId and data", async () => {
    const event = { id: "e2", type: "generation_completed" };
    mockAnalyticsStorage.trackEvent.mockResolvedValue(event);
    const req = createMockReq({
      body: { type: "generation_completed", projectId: "p1", data: { duration: 5000 } },
    });
    const res = createMockRes();
    await getHandler("post", "/events")(req, res);
    expect(mockAnalyticsStorage.trackEvent).toHaveBeenCalledWith("generation_completed", "p1", { duration: 5000 });
    expect(res._json).toEqual(event);
  });

  it("returns 400 for invalid event type", async () => {
    const req = createMockReq({ body: { type: "invalid_type" } });
    const res = createMockRes();
    await getHandler("post", "/events")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid event data");
  });

  it("returns 400 for missing body", async () => {
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/events")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("GET /events", () => {
  it("returns events with default limit", async () => {
    const events = [{ id: "e1" }, { id: "e2" }];
    mockAnalyticsStorage.getEvents.mockResolvedValue(events);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/events")(req, res);
    expect(mockAnalyticsStorage.getEvents).toHaveBeenCalledWith(100, undefined);
    expect(res._json).toEqual(events);
  });

  it("passes limit and type query params", async () => {
    mockAnalyticsStorage.getEvents.mockResolvedValue([]);
    const req = createMockReq({ query: { limit: "50", type: "generation_started" } });
    const res = createMockRes();
    await getHandler("get", "/events")(req, res);
    expect(mockAnalyticsStorage.getEvents).toHaveBeenCalledWith(50, "generation_started");
  });
});

describe("POST /feedback", () => {
  it("submits valid feedback", async () => {
    const feedback = { id: "f1", rating: "positive" };
    mockAnalyticsStorage.submitFeedback.mockResolvedValue(feedback);
    mockAnalyticsStorage.trackEvent.mockResolvedValue({});
    const body = { projectId: "p1", rating: "positive", prompt: "build an app" };
    const req = createMockReq({ body });
    const res = createMockRes();
    await getHandler("post", "/feedback")(req, res);
    expect(mockAnalyticsStorage.submitFeedback).toHaveBeenCalledWith(body);
    expect(mockAnalyticsStorage.trackEvent).toHaveBeenCalledWith("feedback_submitted", "p1", {
      rating: "positive",
      hasComment: false,
    });
    expect(res._json).toEqual(feedback);
  });

  it("tracks hasComment=true when comment is present", async () => {
    mockAnalyticsStorage.submitFeedback.mockResolvedValue({ id: "f2" });
    mockAnalyticsStorage.trackEvent.mockResolvedValue({});
    const body = { projectId: "p1", rating: "negative", prompt: "test", comment: "needs work" };
    const req = createMockReq({ body });
    const res = createMockRes();
    await getHandler("post", "/feedback")(req, res);
    expect(mockAnalyticsStorage.trackEvent).toHaveBeenCalledWith("feedback_submitted", "p1", {
      rating: "negative",
      hasComment: true,
    });
  });

  it("returns 400 for invalid feedback data", async () => {
    const req = createMockReq({ body: { rating: "invalid" } });
    const res = createMockRes();
    await getHandler("post", "/feedback")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid feedback data");
  });

  it("returns 400 for missing required fields", async () => {
    const req = createMockReq({ body: { projectId: "p1" } });
    const res = createMockRes();
    await getHandler("post", "/feedback")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("GET /feedback", () => {
  it("returns feedbacks with default limit", async () => {
    const feedbacks = [{ id: "f1" }];
    mockAnalyticsStorage.getFeedbacks.mockResolvedValue(feedbacks);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/feedback")(req, res);
    expect(mockAnalyticsStorage.getFeedbacks).toHaveBeenCalledWith(100);
    expect(res._json).toEqual(feedbacks);
  });

  it("passes custom limit", async () => {
    mockAnalyticsStorage.getFeedbacks.mockResolvedValue([]);
    const req = createMockReq({ query: { limit: "25" } });
    const res = createMockRes();
    await getHandler("get", "/feedback")(req, res);
    expect(mockAnalyticsStorage.getFeedbacks).toHaveBeenCalledWith(25);
  });
});

describe("GET /overview", () => {
  it("returns overview data", async () => {
    const overview = { totalGenerations: 10, successRate: 80 };
    mockAnalyticsStorage.getOverview.mockResolvedValue(overview);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/overview")(req, res);
    expect(res._json).toEqual(overview);
  });
});

describe("GET /insights", () => {
  it("returns active insights", async () => {
    const insights = [{ id: "i1", title: "Insight" }];
    mockAnalyticsStorage.getActiveInsights.mockResolvedValue(insights);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/insights")(req, res);
    expect(res._json).toEqual(insights);
  });
});

describe("POST /generate-insights", () => {
  const overview = {
    totalGenerations: 50,
    successRate: 85.0,
    averageGenerationTime: 3000,
    feedbackStats: { positive: 10, negative: 5 },
    templateUsage: { blank: 20 },
    recentTrends: [{ date: "2026-02-10", generations: 5, successes: 4 }],
    successfulGenerations: 42,
    failedGenerations: 8,
  };

  it("generates insights from LLM response", async () => {
    mockAnalyticsStorage.getOverview.mockResolvedValue(overview);
    mockAnalyticsStorage.getFeedbacks.mockResolvedValue([]);
    mockAnalyticsStorage.getPositiveFeedbacks.mockResolvedValue([]);
    const savedInsight = { id: "i1", title: "Test Insight" };
    mockAnalyticsStorage.saveInsight.mockResolvedValue(savedInsight);

    mockCreate.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify([{ title: "Test Insight", description: "Description", actionable: true, priority: "high", type: "recommendation" }]),
        },
      }],
    });

    const req = createMockReq({
      body: { settings: { endpoint: "http://localhost:1234/v1", model: "test-model" } },
    });
    const res = createMockRes();
    await getHandler("post", "/generate-insights")(req, res);
    expect(res._json.generated).toBe(1);
    expect(res._json.insights).toEqual([savedInsight]);
  });

  it("handles unparseable LLM response gracefully", async () => {
    mockAnalyticsStorage.getOverview.mockResolvedValue(overview);
    mockAnalyticsStorage.getFeedbacks.mockResolvedValue([]);
    mockAnalyticsStorage.getPositiveFeedbacks.mockResolvedValue([]);

    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "not json" } }],
    });

    const req = createMockReq({
      body: { settings: { endpoint: "http://localhost:1234/v1", model: "test-model" } },
    });
    const res = createMockRes();
    await getHandler("post", "/generate-insights")(req, res);
    expect(res._json.generated).toBe(0);
    expect(res._json.insights).toEqual([]);
  });

  it("returns 400 for invalid request body", async () => {
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/generate-insights")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res._json.error).toBe("Invalid request");
  });
});

describe("POST /query", () => {
  const overview = {
    totalGenerations: 50,
    successRate: 85.0,
    averageGenerationTime: 3000,
    successfulGenerations: 42,
    failedGenerations: 8,
    templateUsage: {},
    recentTrends: [],
  };

  it("answers a valid query", async () => {
    mockAnalyticsStorage.getOverview.mockResolvedValue(overview);
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "Your success rate is 85%." } }],
    });

    const req = createMockReq({
      body: { query: "What is my success rate?", settings: { endpoint: "http://localhost:1234/v1", model: "test" } },
    });
    const res = createMockRes();
    await getHandler("post", "/query")(req, res);
    expect(res._json.answer).toBe("Your success rate is 85%.");
    expect(res._json.data).toEqual(overview);
    expect(res._json.visualization).toBe("number");
  });

  it("returns fallback when LLM returns empty", async () => {
    mockAnalyticsStorage.getOverview.mockResolvedValue(overview);
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "" } }],
    });

    const req = createMockReq({
      body: { query: "test", settings: { endpoint: "http://localhost:1234/v1", model: "test" } },
    });
    const res = createMockRes();
    await getHandler("post", "/query")(req, res);
    expect(res._json.answer).toContain("couldn't analyze");
  });

  it("returns 400 for missing query", async () => {
    const req = createMockReq({
      body: { query: "", settings: { endpoint: "http://localhost:1234/v1", model: "test" } },
    });
    const res = createMockRes();
    await getHandler("post", "/query")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 400 for missing settings", async () => {
    const req = createMockReq({ body: { query: "test" } });
    const res = createMockRes();
    await getHandler("post", "/query")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("GET /code-inventory", () => {
  it("returns code inventory with no projects", async () => {
    mockStorage.getProjectSummaries.mockResolvedValue([]);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/code-inventory")(req, res);
    expect(res._json.summary.totalProjects).toBe(0);
    expect(res._json.summary.totalFiles).toBe(0);
    expect(res._json.projects).toEqual([]);
  });

  it("returns inventory for projects with generatedFiles", async () => {
    const summary = {
      id: "p1",
      name: "Test App",
      description: "desc",
      createdAt: 1000,
      updatedAt: 2000,
      messageCount: 0,
      fileCount: 2,
      hasCode: true,
    };
    const fullProject = {
      id: "p1",
      name: "Test App",
      description: "desc",
      generatedFiles: [
        { path: "src/App.tsx", content: "line1\nline2\nline3" },
        { path: "src/index.css", content: "body {}" },
      ],
      generatedCode: "",
      createdAt: 1000,
      updatedAt: 2000,
      lastPrompt: "make an app",
      messages: [],
    };
    mockStorage.getProjectSummaries.mockResolvedValue([summary]);
    mockStorage.getProject.mockResolvedValue(fullProject);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/code-inventory")(req, res);
    expect(res._json.summary.totalProjects).toBe(1);
    expect(res._json.summary.totalFiles).toBe(2);
    expect(res._json.summary.totalLines).toBe(4);
    expect(res._json.languageBreakdown).toBeDefined();
    expect(res._json.projects[0].name).toBe("Test App");
  });

  it("returns inventory for projects with generatedCode", async () => {
    const summary = {
      id: "p1",
      name: "Single File",
      description: "",
      createdAt: 1000,
      updatedAt: 2000,
      messageCount: 0,
      fileCount: 0,
      hasCode: true,
    };
    const fullProject = {
      id: "p1",
      name: "Single File",
      description: "",
      generatedFiles: null,
      generatedCode: "function App() {\n  return null;\n}",
      createdAt: 1000,
      updatedAt: 2000,
      lastPrompt: null,
      messages: [{ content: "prompt text" }],
    };
    mockStorage.getProjectSummaries.mockResolvedValue([summary]);
    mockStorage.getProject.mockResolvedValue(fullProject);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/code-inventory")(req, res);
    expect(res._json.summary.projectsWithCode).toBe(1);
    expect(res._json.projects[0].files[0].language).toBe("React JSX");
  });
});

describe("GET /export-manifest", () => {
  it("returns export manifest", async () => {
    const summary = {
      id: "p1",
      name: "App",
      description: "desc",
      createdAt: 1000,
      updatedAt: 2000,
      messageCount: 0,
      fileCount: 1,
      hasCode: false,
    };
    const fullProject = {
      id: "p1",
      name: "App",
      description: "desc",
      generatedFiles: [{ path: "a.js", content: "" }],
      generatedCode: "",
      createdAt: 1000,
      updatedAt: 2000,
      lastPrompt: "build",
      messages: [],
    };
    mockStorage.getProjectSummaries.mockResolvedValue([summary]);
    mockStorage.getProject.mockResolvedValue(fullProject);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/export-manifest")(req, res);
    expect(res._json.generator).toBe("LocalForge");
    expect(res._json.totalProjects).toBe(1);
    expect(res._json.projects[0].id).toBe("p1");
    expect(res._json.exportedAt).toBeDefined();
  });

  it("returns empty manifest when no projects", async () => {
    mockStorage.getProjectSummaries.mockResolvedValue([]);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/export-manifest")(req, res);
    expect(res._json.totalProjects).toBe(0);
    expect(res._json.projects).toEqual([]);
  });
});

describe("GET /successful-prompts", () => {
  it("returns successful prompts with default limit", async () => {
    const feedbacks = [
      { prompt: "build a todo app", templateUsed: "blank", timestamp: 1000 },
      { prompt: "build a chat app", templateUsed: null, timestamp: 2000 },
    ];
    mockAnalyticsStorage.getPositiveFeedbacks.mockResolvedValue(feedbacks);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/successful-prompts")(req, res);
    expect(res._json).toHaveLength(2);
    expect(res._json[0].prompt).toBe("build a todo app");
  });

  it("respects custom limit", async () => {
    const feedbacks = Array(20).fill(null).map((_, i) => ({
      prompt: `prompt ${i}`, templateUsed: null, timestamp: i,
    }));
    mockAnalyticsStorage.getPositiveFeedbacks.mockResolvedValue(feedbacks);
    const req = createMockReq({ query: { limit: "5" } });
    const res = createMockRes();
    await getHandler("get", "/successful-prompts")(req, res);
    expect(res._json).toHaveLength(5);
  });
});
