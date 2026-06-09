import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

vi.mock("../../services/multi-step-reasoning.service", () => ({
  multiStepReasoningService: {
    decomposeTask: vi.fn(),
    getChain: vi.fn(),
    getChainProgress: vi.fn(),
    skipStep: vi.fn(),
    abortChain: vi.fn(),
  },
}));
vi.mock("../../services/extended-thinking.service", () => ({
  extendedThinkingService: {
    getAllModes: vi.fn(),
    getConfig: vi.fn(),
    setMode: vi.fn(),
    shouldTriggerExtended: vi.fn(),
    analyzeComplexity: vi.fn(),
    startSession: vi.fn(),
    getSession: vi.fn(),
    addStep: vi.fn(),
    completeSession: vi.fn(),
    generateThinkingPrompt: vi.fn(),
    getStats: vi.fn(),
  },
}));
vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));

import { multiStepReasoningService } from "../../services/multi-step-reasoning.service";
import { extendedThinkingService } from "../../services/extended-thinking.service";
import { registerReasoningRoutes } from "../optimization/reasoning.routes";

function createApp() {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerReasoningRoutes(router);
  app.use(router);
  return app;
}

describe("reasoning routes", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createApp();
  });

  describe("POST /reasoning/decompose", () => {
    it("should decompose a task", async () => {
      vi.mocked(multiStepReasoningService.decomposeTask).mockReturnValue({ chainId: "c1", steps: [] } as any);

      const res = await request(app).post("/reasoning/decompose").send({
        projectId: "p1",
        objective: "build a login page",
      });
      expect(res.status).toBe(200);
      expect(res.body.chainId).toBe("c1");
    });

    it("should return 400 with invalid body", async () => {
      const res = await request(app).post("/reasoning/decompose").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("GET /reasoning/chains/:chainId", () => {
    it("should return a chain", async () => {
      vi.mocked(multiStepReasoningService.getChain).mockReturnValue({ id: "c1" } as any);

      const res = await request(app).get("/reasoning/chains/c1");
      expect(res.status).toBe(200);
      expect(res.body.id).toBe("c1");
    });

    it("should return error when not found", async () => {
      vi.mocked(multiStepReasoningService.getChain).mockReturnValue(null as any);

      const res = await request(app).get("/reasoning/chains/unknown");
      expect(res.status).toBe(200);
      expect(res.body.error).toBe("Chain not found");
    });
  });

  describe("GET /reasoning/chains/:chainId/progress", () => {
    it("should return chain progress", async () => {
      vi.mocked(multiStepReasoningService.getChainProgress).mockReturnValue({ completed: 2, total: 5 } as any);

      const res = await request(app).get("/reasoning/chains/c1/progress");
      expect(res.status).toBe(200);
      expect(res.body.completed).toBe(2);
    });
  });

  describe("POST /reasoning/chains/:chainId/steps/:stepId/skip", () => {
    it("should skip a step", async () => {
      vi.mocked(multiStepReasoningService.skipStep).mockReturnValue(true);

      const res = await request(app).post("/reasoning/chains/c1/steps/s1/skip").send({ reason: "not needed" });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe("POST /reasoning/chains/:chainId/abort", () => {
    it("should abort a chain", async () => {
      vi.mocked(multiStepReasoningService.abortChain).mockReturnValue(true);

      const res = await request(app).post("/reasoning/chains/c1/abort");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe("GET /thinking/modes", () => {
    it("should return all thinking modes", async () => {
      vi.mocked(extendedThinkingService.getAllModes).mockReturnValue(["fast", "deep"] as any);

      const res = await request(app).get("/thinking/modes");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(["fast", "deep"]);
    });
  });

  describe("GET /thinking", () => {
    it("should return thinking config", async () => {
      vi.mocked(extendedThinkingService.getConfig).mockReturnValue({ mode: "auto" } as any);

      const res = await request(app).get("/thinking");
      expect(res.status).toBe(200);
      expect(res.body.mode).toBe("auto");
    });
  });

  describe("PUT /thinking", () => {
    it("should set thinking mode", async () => {
      const res = await request(app).put("/thinking").send({ mode: "deep", projectId: "p1" });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(extendedThinkingService.setMode).toHaveBeenCalledWith("deep", "p1");
    });

    it("should return 400 with invalid body", async () => {
      const res = await request(app).put("/thinking").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("POST /thinking/should-trigger", () => {
    it("should check if extended thinking should trigger", async () => {
      vi.mocked(extendedThinkingService.shouldTriggerExtended).mockReturnValue({ shouldTrigger: true } as any);

      const res = await request(app).post("/thinking/should-trigger").send({ prompt: "complex problem" });
      expect(res.status).toBe(200);
      expect(res.body.shouldTrigger).toBe(true);
    });

    it("should return 400 without prompt", async () => {
      const res = await request(app).post("/thinking/should-trigger").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("POST /thinking/analyze-complexity", () => {
    it("should analyze complexity", async () => {
      vi.mocked(extendedThinkingService.analyzeComplexity).mockReturnValue({ score: 8 } as any);

      const res = await request(app).post("/thinking/analyze-complexity").send({ prompt: "refactor entire app" });
      expect(res.status).toBe(200);
      expect(res.body.score).toBe(8);
    });

    it("should return 400 without prompt", async () => {
      const res = await request(app).post("/thinking/analyze-complexity").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("POST /thinking/sessions", () => {
    it("should start a thinking session", async () => {
      vi.mocked(extendedThinkingService.startSession).mockReturnValue({ id: "s1" } as any);

      const res = await request(app).post("/thinking/sessions").send({
        projectId: "p1",
        prompt: "design a system",
      });
      expect(res.status).toBe(200);
      expect(res.body.id).toBe("s1");
    });

    it("should return 400 with invalid body", async () => {
      const res = await request(app).post("/thinking/sessions").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("GET /thinking/sessions/:sessionId", () => {
    it("should return a session", async () => {
      vi.mocked(extendedThinkingService.getSession).mockReturnValue({ id: "s1" } as any);

      const res = await request(app).get("/thinking/sessions/s1");
      expect(res.status).toBe(200);
      expect(res.body.id).toBe("s1");
    });

    it("should return error when not found", async () => {
      vi.mocked(extendedThinkingService.getSession).mockReturnValue(null as any);

      const res = await request(app).get("/thinking/sessions/unknown");
      expect(res.status).toBe(200);
      expect(res.body.error).toBe("Session not found");
    });
  });

  describe("POST /thinking/sessions/:sessionId/steps", () => {
    it("should add a thinking step", async () => {
      vi.mocked(extendedThinkingService.addStep).mockReturnValue({ id: "step1" } as any);

      const res = await request(app).post("/thinking/sessions/s1/steps").send({
        type: "analyze",
        content: "Analyzing requirements",
      });
      expect(res.status).toBe(200);
      expect(res.body.id).toBe("step1");
    });

    it("should return 400 with invalid body", async () => {
      const res = await request(app).post("/thinking/sessions/s1/steps").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("POST /thinking/sessions/:sessionId/complete", () => {
    it("should complete a session", async () => {
      vi.mocked(extendedThinkingService.completeSession).mockReturnValue({ id: "s1", status: "completed" } as any);

      const res = await request(app).post("/thinking/sessions/s1/complete").send({
        conclusion: "Done",
        confidence: 0.9,
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("completed");
    });

    it("should return 400 with invalid body", async () => {
      const res = await request(app).post("/thinking/sessions/s1/complete").send({});
      expect(res.status).toBe(400);
    });
  });

  describe("GET /thinking/sessions/:sessionId/prompt", () => {
    it("should return thinking prompt", async () => {
      vi.mocked(extendedThinkingService.getSession).mockReturnValue({ id: "s1" } as any);
      vi.mocked(extendedThinkingService.generateThinkingPrompt).mockReturnValue("Think deeply...");

      const res = await request(app).get("/thinking/sessions/s1/prompt");
      expect(res.status).toBe(200);
      expect(res.body.prompt).toBe("Think deeply...");
    });

    it("should return 404 when session not found", async () => {
      vi.mocked(extendedThinkingService.getSession).mockReturnValue(null as any);

      const res = await request(app).get("/thinking/sessions/unknown/prompt");
      expect(res.status).toBe(404);
    });
  });

  describe("GET /thinking/stats", () => {
    it("should return thinking stats", async () => {
      vi.mocked(extendedThinkingService.getStats).mockReturnValue({ sessions: 10 } as any);

      const res = await request(app).get("/thinking/stats");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ sessions: 10 });
    });
  });
});
