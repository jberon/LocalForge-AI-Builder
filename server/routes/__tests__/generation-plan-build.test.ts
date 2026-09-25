import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/errors", () => ({
  getErrorMessage: (e: any) => e?.message || String(e),
}));
vi.mock("../../lib/constants", async () => {
  const actual = await vi.importActual("../../lib/constants");
  return {
    ...actual,
    LLM: { DEFAULT_ENDPOINT: "http://localhost:1234/v1" },
    TIMING: { CLEANUP_INTERVAL_MS: 60000, RATE_LIMIT_WINDOW_MS: 60000 },
  };
});
vi.mock("../../middleware/rate-limiter", () => ({
  chatRateLimit: (_req: any, _res: any, next: any) => next(),
  generateRateLimit: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../middleware/rate-limit", () => ({
  generationRateLimiter: (_req: any, _res: any, next: any) => next(),
  createRateLimiter: () => (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../lib/async-handler", () => ({
  asyncHandler: (fn: any) => fn,
}));

vi.mock("../../lib/sse", () => ({
  createSSEConnection: vi.fn((_req: any, res: any) => ({
    sendData: vi.fn(),
    send: vi.fn(),
    close: vi.fn(() => { if (!res.writableEnded) res.end(); }),
    isConnected: vi.fn(() => true),
    onClose: vi.fn(),
  })),
  sseConnectionManager: { getStats: vi.fn() },
}));

const mockStorage = {
  getProject: vi.fn(),
  updateProject: vi.fn(),
  addMessage: vi.fn(),
  withProjectTransaction: vi.fn(async (_id: string, work: (store: any) => Promise<unknown>) => work(mockStorage)),
};

vi.mock("../../storage", () => ({
  storage: mockStorage,
}));

const mockGenerateFullStack = vi.fn();
vi.mock("../../code-generator", () => ({
  generateFullStackProject: mockGenerateFullStack,
}));

const mockValidateGeneratedCode = vi.fn();
vi.mock("../../generators/validator", () => ({
  validateGeneratedCode: mockValidateGeneratedCode,
}));

vi.mock("../../llm-client", () => ({
  createLLMClient: vi.fn(),
  LLM_DEFAULTS: {
    temperature: { planner: 0.3, builder: 0.5 },
    maxTokens: { plan: 4000, fullStack: 8000, quickApp: 4000 },
  },
  getActiveLLMClient: vi.fn(() => ({
    client: { chat: { completions: { create: vi.fn() } } },
    isCloud: false,
  })),
}));

vi.mock("../llm", () => ({
  SYSTEM_PROMPT: "system",
  REFINEMENT_SYSTEM: "refine",
}));

vi.mock("../../services/web-search.service", () => ({
  searchWeb: vi.fn(),
  formatSearchResultsForContext: vi.fn(),
}));

vi.mock("../../services/web-search-classifier.service", () => ({
  shouldUseWebSearch: vi.fn(),
  decideWebSearchAction: vi.fn(),
}));

vi.mock("../../services/orchestrator.service", () => ({
  createOrchestrator: vi.fn(),
}));

vi.mock("../../services/production-orchestrator.service", () => ({
  createProductionOrchestrator: vi.fn(),
}));

vi.mock("../../lib/validation", () => ({
  validateBody: vi.fn(),
}));

vi.mock("../../services/code-quality-pipeline.service", () => ({
  codeQualityPipelineService: { analyzeAndFix: vi.fn() },
}));

vi.mock("../../services/chat-generation.service", () => ({
  chatGenerationService: { handleChat: vi.fn(), handleRefine: vi.fn() },
}));

vi.mock("../../db", () => ({ db: null }));

import express from "express";
import request from "supertest";

const validDataModel = {
  entities: [
    {
      id: "entity1",
      name: "User",
      fields: [{ id: "field1", name: "email", type: "email", required: true }],
    },
  ],
  enableDatabase: false,
};

async function createApp() {
  const mod = await import("../generation/index");
  const app = express();
  app.use(express.json());
  app.use("/api/projects", mod.default);
  return app;
}

describe("Plan-Build Routes", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockStorage.getProject.mockReset();
    mockStorage.updateProject.mockReset();
    mockStorage.addMessage.mockReset();
    mockGenerateFullStack.mockReset();
    mockValidateGeneratedCode.mockReset();
    app = await createApp();
  });

  describe("POST /:id/generate-fullstack", () => {
    it("returns 400 for missing projectName", async () => {
      const res = await request(app)
        .post("/api/projects/proj1/generate-fullstack")
        .send({ dataModel: validDataModel });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Invalid request");
    });

    it("returns 400 for missing dataModel", async () => {
      const res = await request(app)
        .post("/api/projects/proj1/generate-fullstack")
        .send({ projectName: "MyApp" });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Invalid request");
    });

    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/projects/proj1/generate-fullstack")
        .send({ projectName: "MyApp", dataModel: validDataModel });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });

    it("generates fullstack project successfully", async () => {
      const mockProject = { id: "proj1", name: "Test", messages: [] };
      mockStorage.getProject
        .mockResolvedValueOnce(mockProject)
        .mockResolvedValueOnce({ ...mockProject, generatedFiles: [{ path: "index.ts", content: "code" }] });
      mockGenerateFullStack.mockReturnValue([{ path: "index.ts", content: "code" }]);
      mockValidateGeneratedCode.mockReturnValue({ valid: true, errors: [], warnings: [] });

      const res = await request(app)
        .post("/api/projects/proj1/generate-fullstack")
        .send({ projectName: "MyApp", dataModel: validDataModel });

      expect(res.status).toBe(200);
      expect(mockGenerateFullStack).toHaveBeenCalledWith("MyApp", validDataModel);
      expect(mockStorage.updateProject).toHaveBeenCalled();
      expect(mockStorage.addMessage).toHaveBeenCalled();
    });
  });

  describe("POST /:id/plan/approve", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/projects/proj1/plan/approve")
        .send({});

      expect(res.status).toBe(404);
    });

    it("returns 400 when no plan exists", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: null });

      const res = await request(app)
        .post("/api/projects/proj1/plan/approve")
        .send({});

      expect(res.status).toBe(400);
    });

    it("approves plan successfully", async () => {
      const plan = { id: "plan1", summary: "Build app", steps: [], status: "draft" };
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan });
      mockStorage.updateProject.mockResolvedValue(undefined);

      const res = await request(app)
        .post("/api/projects/proj1/plan/approve")
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.plan.status).toBe("approved");
      expect(res.body.plan.approvedAt).toBeDefined();
    });

    it("rejects stale approval and leaves the draft unchanged", async () => {
      const { initialProductBrief } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Build app", steps: [], assumptions: [] });
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "draft", brief: { ...brief, version: 3 },
      } });
      const res = await request(app).post("/api/projects/proj1/plan/approve")
        .send({ planId: "plan1", expectedVersion: 2 });
      expect(res.status).toBe(409);
      expect(mockStorage.updateProject).not.toHaveBeenCalled();
    });

    it("approves a complete current brief with immutable revision reference", async () => {
      const { initialProductBrief, briefDigest } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Records", steps: [{
        id: "1", title: "List records", description: "Shows saved rows",
        type: "component", status: "pending",
      }], assumptions: [] });
      Object.assign(brief, {
        targetUsers: ["Operator"], workflows: ["Save record"], screens: ["Records"],
        dataNeeds: ["Store records locally"], nonGoals: ["Payments"], questions: [],
        states: { empty: "Show empty", loading: "Show progress", error: "Show retry", success: "Show saved" },
      });
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "draft", brief,
      } });
      const res = await request(app).post("/api/projects/proj1/plan/approve")
        .send({ planId: "plan1", expectedVersion: 1 });
      expect(res.status).toBe(200);
      expect(res.body.plan.approvedBriefVersion).toBe(1);
      expect(res.body.plan.approvedBriefDigest).toBe(briefDigest(brief));
    });
  });

  describe("PUT /:id/plan/brief", () => {
    it("revises a completed brief while retaining its approved revision and run", async () => {
      const { initialProductBrief, briefDigest } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Invoice tool", assumptions: [], steps: [] });
      const run = { id: "run-1", briefVersion: 1, briefDigest: briefDigest(brief), startedAt: 10 };
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "completed", brief, approvedAt: 9,
        approvedBriefVersion: 1, approvedBriefDigest: run.briefDigest, buildRun: run,
      } });
      const { version, ...body } = brief;
      const res = await request(app).put("/api/projects/proj1/plan/brief")
        .send({ planId: "plan1", expectedVersion: 1, brief: { ...body, workflows: ["Review invoices"] } });
      expect(res.status).toBe(200);
      expect(res.body.plan).toMatchObject({
        status: "draft", brief: { version: 2 },
        briefHistory: [{ brief: { version: 1 }, buildRun: run }],
      });
      expect(res.body.plan.buildRun).toBeUndefined();
    });

    it("rejects editing from a stale tab before changing the plan", async () => {
      const { initialProductBrief } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Records", steps: [], assumptions: [] });
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "draft", brief: { ...brief, version: 2 },
      } });
      const { version, ...body } = brief;
      const res = await request(app).put("/api/projects/proj1/plan/brief")
        .send({ planId: "plan1", expectedVersion: 1, brief: body });
      expect(res.status).toBe(409);
      expect(mockStorage.updateProject).not.toHaveBeenCalled();
    });

    it("saves an incremented draft and invalidates the old approval", async () => {
      const { initialProductBrief } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Records", steps: [], assumptions: [] });
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "approved", brief, approvedAt: 123,
        approvedBriefVersion: 1, approvedBriefDigest: "old",
      } });
      const { version, ...body } = brief;
      const res = await request(app).put("/api/projects/proj1/plan/brief")
        .send({ planId: "plan1", expectedVersion: 1, brief: {
          ...body, targetUsers: ["Bookkeeper"], workflows: ["Add an invoice"],
          criteria: [{ id: "new-row", outcome: "Invoice appears in list", verification: "manual", progress: "passed" }],
        } });
      expect(res.status).toBe(200);
      expect(res.body.plan.brief.version).toBe(2);
      expect(res.body.plan.status).toBe("draft");
      expect(res.body.plan.approvedBriefDigest).toBeUndefined();
      expect(res.body.plan.briefHistory).toHaveLength(1);
      expect(res.body.plan.briefHistory[0]).toMatchObject({
        brief: { version: 1 }, digest: "old",
      });
      expect(res.body.plan.brief.criteria[0].progress).toBe("pending");
    });
  });

  describe("POST /:id/build", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/projects/proj1/build")
        .send({});

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });

    it("returns 400 when no plan exists", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: null });

      const res = await request(app)
        .post("/api/projects/proj1/build")
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("No plan found. Create a plan first.");
    });

    it("returns 400 when plan is not approved", async () => {
      mockStorage.getProject.mockResolvedValue({
        id: "proj1",
        plan: { status: "draft", steps: [] },
      });

      const res = await request(app)
        .post("/api/projects/proj1/build")
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Plan must be approved before building.");
    });

    it("does not start a reliable build from a stale approved brief", async () => {
      const { initialProductBrief } = await import("../../services/product-brief.service");
      const brief = initialProductBrief({ summary: "Records", steps: [], assumptions: [] });
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: {
        id: "plan1", status: "approved", brief, approvedBriefVersion: 1, approvedBriefDigest: "obsolete",
      } });
      const res = await request(app).post("/api/projects/proj1/build")
        .send({ planId: "plan1", briefVersion: 1, briefDigest: "obsolete" });
      expect(res.status).toBe(409);
      expect(mockStorage.updateProject).not.toHaveBeenCalled();
    });
  });

  describe("GET /:id/plan", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app).get("/api/projects/proj1/plan");

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });

    it("returns plan when exists", async () => {
      const plan = { id: "plan1", summary: "Build app", steps: [] };
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan });

      const res = await request(app).get("/api/projects/proj1/plan");

      expect(res.status).toBe(200);
      expect(res.body.plan).toEqual(plan);
    });

    it("returns null plan when no plan exists", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "proj1" });

      const res = await request(app).get("/api/projects/proj1/plan");

      expect(res.status).toBe(200);
      expect(res.body.plan).toBeNull();
    });
  });

  describe("DELETE /:id/plan", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app).delete("/api/projects/proj1/plan");

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });

    it("deletes plan successfully", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "proj1", plan: { id: "plan1" } });
      mockStorage.updateProject.mockResolvedValue(undefined);

      const res = await request(app).delete("/api/projects/proj1/plan");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockStorage.updateProject).toHaveBeenCalledWith("proj1", { plan: undefined });
    });
  });

  describe("POST /:id/plan (SSE)", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/projects/proj1/plan")
        .send({ prompt: "Build a todo app" });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });
  });
});
