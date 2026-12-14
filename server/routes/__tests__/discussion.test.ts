import { describe, it, expect, vi, beforeEach } from "vitest";

const mockDiscussionModeService = {
  getSession: vi.fn(),
  getOrCreateSession: vi.fn(),
  addMessage: vi.fn(),
  classifyIntent: vi.fn(),
  buildContextMessages: vi.fn(),
  analyzeConversation: vi.fn(),
  getSessionByProject: vi.fn(),
  clearProjectSession: vi.fn(),
  getStats: vi.fn(),
  getSystemPrompt: vi.fn(),
};

const mockSSE = {
  sendData: vi.fn(),
  close: vi.fn(),
  onClose: vi.fn(),
  isConnected: vi.fn().mockReturnValue(true),
};

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../services/discussion-mode.service", () => ({
  discussionModeService: mockDiscussionModeService,
}));
vi.mock("../../llm-client", () => ({
  getActiveLLMClient: vi.fn().mockReturnValue(null),
}));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));
vi.mock("../../lib/sse", () => ({
  createSSEConnection: vi.fn().mockReturnValue({
    sendData: vi.fn(),
    close: vi.fn(),
    onClose: vi.fn(),
    isConnected: vi.fn().mockReturnValue(true),
  }),
}));
vi.mock("../../middleware/rate-limiter", () => ({
  discussionRateLimit: (_req: any, _res: any, next: any) => next(),
}));

function createMockReq(overrides: any = {}): any {
  return { query: {}, params: {}, body: {}, ...overrides };
}

function createMockRes(): any {
  const res: any = { statusCode: 200, _json: null, _headers: {} as Record<string, string>, headersSent: false };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.json = vi.fn((data: any) => { res._json = data; return res; });
  res.setHeader = vi.fn((k: string, v: string) => { res._headers[k] = v; return res; });
  res.write = vi.fn();
  res.end = vi.fn();
  res.flush = vi.fn();
  return res;
}

let router: any;

beforeEach(async () => {
  vi.clearAllMocks();
  mockDiscussionModeService.classifyIntent.mockReturnValue({ intent: "discuss", confidence: 0.8 });
  mockDiscussionModeService.buildContextMessages.mockReturnValue([]);
  mockDiscussionModeService.getOrCreateSession.mockReturnValue({ id: "sess-1", projectId: "p1" });
  mockDiscussionModeService.getSystemPrompt.mockReturnValue("You are a helpful assistant.");
  mockDiscussionModeService.analyzeConversation.mockReturnValue({ hasActionableIdeas: false, suggestedPrompt: null });
  const mod = await import("../discussion");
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

describe("GET /session/:projectId", () => {
  it("returns null session when not found", async () => {
    mockDiscussionModeService.getSessionByProject.mockReturnValue(null);
    const req = createMockReq({ params: { projectId: "p1" } });
    const res = createMockRes();
    await getHandler("get", "/session/:projectId")(req, res);
    expect(res._json).toEqual({ session: null, messages: [] });
  });

  it("returns session data when found", async () => {
    const session = {
      id: "sess-1",
      projectId: "p1",
      createdAt: 1000,
      lastActiveAt: 2000,
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
      ],
    };
    mockDiscussionModeService.getSessionByProject.mockReturnValue(session);
    const req = createMockReq({ params: { projectId: "p1" } });
    const res = createMockRes();
    await getHandler("get", "/session/:projectId")(req, res);
    expect(res._json.session.id).toBe("sess-1");
    expect(res._json.session.messageCount).toBe(2);
    expect(res._json.messages).toEqual(session.messages);
  });
});

describe("POST /analyze/:sessionId", () => {
  it("returns conversation analysis", async () => {
    const analysis = { hasActionableIdeas: true, suggestedPrompt: "Build a todo app" };
    mockDiscussionModeService.analyzeConversation.mockReturnValue(analysis);
    const req = createMockReq({ params: { sessionId: "sess-1" } });
    const res = createMockRes();
    await getHandler("post", "/analyze/:sessionId")(req, res);
    expect(mockDiscussionModeService.analyzeConversation).toHaveBeenCalledWith("sess-1");
    expect(res._json).toEqual(analysis);
  });
});

describe("POST /classify-intent", () => {
  it("classifies message intent", () => {
    mockDiscussionModeService.classifyIntent.mockReturnValue({ intent: "build", confidence: 0.9 });
    const req = createMockReq({ body: { message: "I want to build an app" } });
    const res = createMockRes();
    getHandler("post", "/classify-intent")(req, res);
    expect(mockDiscussionModeService.classifyIntent).toHaveBeenCalledWith("I want to build an app");
    expect(res._json).toEqual({ intent: "build", confidence: 0.9 });
  });

  it("returns 400 for missing message", () => {
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    getHandler("post", "/classify-intent")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 400 for invalid message type", () => {
    const req = createMockReq({ body: { message: 123 } });
    const res = createMockRes();
    getHandler("post", "/classify-intent")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("DELETE /session/:projectId", () => {
  it("clears project session", async () => {
    mockDiscussionModeService.clearProjectSession.mockReturnValue(true);
    const req = createMockReq({ params: { projectId: "p1" } });
    const res = createMockRes();
    await getHandler("delete", "/session/:projectId")(req, res);
    expect(mockDiscussionModeService.clearProjectSession).toHaveBeenCalledWith("p1");
    expect(res._json).toEqual({ cleared: true });
  });

  it("returns false when no session to clear", async () => {
    mockDiscussionModeService.clearProjectSession.mockReturnValue(false);
    const req = createMockReq({ params: { projectId: "p-none" } });
    const res = createMockRes();
    await getHandler("delete", "/session/:projectId")(req, res);
    expect(res._json).toEqual({ cleared: false });
  });
});

describe("GET /stats", () => {
  it("returns discussion stats", async () => {
    const stats = { totalSessions: 5, activeSessions: 2, totalMessages: 100 };
    mockDiscussionModeService.getStats.mockReturnValue(stats);
    const req = createMockReq();
    const res = createMockRes();
    await getHandler("get", "/stats")(req, res);
    expect(res._json).toEqual(stats);
  });
});

describe("POST /message", () => {
  it("returns 400 for invalid request body", async () => {
    const req = createMockReq({ body: {} });
    const res = createMockRes();
    await getHandler("post", "/message")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("returns 400 for empty message", async () => {
    const req = createMockReq({ body: { projectId: "p1", message: "" } });
    const res = createMockRes();
    await getHandler("post", "/message")(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("POST /message session ownership", () => {
  it("ignores a session id that belongs to another project", async () => {
    mockDiscussionModeService.getSession.mockReturnValue({ id: "sess-other", projectId: "p2", messages: [] });
    const req = createMockReq({ body: { projectId: "p1", message: "hi", sessionId: "sess-other" } });
    await getHandler("post", "/message")(req, createMockRes());
    expect(mockDiscussionModeService.getOrCreateSession).toHaveBeenCalledWith("p1");
    expect(mockDiscussionModeService.addMessage).toHaveBeenCalledWith("sess-1", "user", "hi");
    expect(mockDiscussionModeService.addMessage).not.toHaveBeenCalledWith("sess-other", expect.anything(), expect.anything());
  });

  it("keeps using the session id when it belongs to the same project", async () => {
    mockDiscussionModeService.getSession.mockReturnValue({ id: "sess-own", projectId: "p1", messages: [] });
    const req = createMockReq({ body: { projectId: "p1", message: "hi", sessionId: "sess-own" } });
    await getHandler("post", "/message")(req, createMockRes());
    expect(mockDiscussionModeService.addMessage).toHaveBeenCalledWith("sess-own", "user", "hi");
  });
});
