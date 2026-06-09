import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

vi.mock("../../lib/async-handler", () => ({ asyncHandler: (fn: any) => fn }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("../../storage", () => ({
  storage: {
    getProject: vi.fn(),
  },
}));

vi.mock("../../services/prompt-enhancer.service", () => ({
  promptEnhancerService: {},
}));

vi.mock("../../services/review-learning.service", () => ({
  reviewLearningService: {
    getLearnings: vi.fn(() => null),
    loadFromHistory: vi.fn(async () => {}),
  },
}));

vi.mock("../../services/smart-suggestions.service", () => ({
  smartSuggestionsService: {
    analyze: vi.fn(() => []),
  },
}));

vi.mock("../../services/smart-context.service", () => ({
  smartContextService: {
    getProjectMemory: vi.fn(() => null),
    updateProjectMemory: vi.fn(() => null),
  },
}));

vi.mock("../../services/feedback-learning.service", () => ({
  feedbackLearningService: {
    getProjectPatterns: vi.fn(() => []),
    getStats: vi.fn(() => ({
      totalFeedback: 0,
      learnedPatterns: 0,
      applicationRate: 0,
      topCategories: [],
    })),
  },
}));

vi.mock("../../services/project-state.service", () => ({
  projectStateService: {
    getState: vi.fn(() => null),
  },
}));

import { storage } from "../../storage";
import { reviewLearningService } from "../../services/review-learning.service";
import { smartSuggestionsService } from "../../services/smart-suggestions.service";
import { smartContextService } from "../../services/smart-context.service";
import { feedbackLearningService } from "../../services/feedback-learning.service";
import { projectStateService } from "../../services/project-state.service";

function createApp(router: any) {
  const app = express();
  app.use(express.json());
  app.use(router);
  return app;
}

let app: express.Express;

beforeEach(async () => {
  vi.clearAllMocks();
  const mod = await import("../intelligence");
  app = createApp(mod.default);
});

describe("intelligence routes", () => {
  describe("GET /:id/intelligence/status", () => {
    it("returns 404 when the project does not exist", async () => {
      vi.mocked(storage.getProject).mockResolvedValue(undefined as any);
      const res = await request(app).get("/missing/intelligence/status");
      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Project not found");
    });

    it("returns intelligence status for an existing project", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      const res = await request(app).get("/p1/intelligence/status");
      expect(res.status).toBe(200);
      expect(res.body.projectId).toBe("p1");
      expect(res.body.features.promptEnhancement.active).toBe(true);
      expect(res.body.feedbackPatterns).toBe(0);
    });

    it("includes project state when available", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      vi.mocked(projectStateService.getState).mockReturnValue({
        totalGenerations: 3,
        totalRefinements: 1,
        features: [{ status: "built" }, { status: "planned" }],
        health: { renders: true },
      } as any);
      const res = await request(app).get("/p1/intelligence/status");
      expect(res.status).toBe(200);
      expect(res.body.projectState.totalGenerations).toBe(3);
      expect(res.body.projectState.featuresBuilt).toBe(1);
      expect(res.body.projectState.healthStatus).toBe("healthy");
    });
  });

  describe("GET /:id/intelligence/suggestions", () => {
    it("returns 404 when the project does not exist", async () => {
      vi.mocked(storage.getProject).mockResolvedValue(undefined as any);
      const res = await request(app).get("/missing/intelligence/suggestions");
      expect(res.status).toBe(404);
    });

    it("returns an empty list when there is no generated code", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      const res = await request(app).get("/p1/intelligence/suggestions");
      expect(res.status).toBe(200);
      expect(res.body.suggestions).toEqual([]);
    });

    it("analyzes generated code and returns suggestions", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({
        id: "p1",
        name: "Demo",
        generatedCode: "const x = 1;",
        lastPrompt: "make x",
      } as any);
      vi.mocked(smartSuggestionsService.analyze).mockReturnValue([{ id: "s1" }] as any);
      const res = await request(app).get("/p1/intelligence/suggestions");
      expect(res.status).toBe(200);
      expect(res.body.suggestions).toEqual([{ id: "s1" }]);
      expect(smartSuggestionsService.analyze).toHaveBeenCalledWith("const x = 1;", "make x");
    });
  });

  describe("GET /:id/intelligence/memory", () => {
    it("returns 404 when the project does not exist", async () => {
      vi.mocked(storage.getProject).mockResolvedValue(undefined as any);
      const res = await request(app).get("/missing/intelligence/memory");
      expect(res.status).toBe(404);
    });

    it("returns null memory when no history exists", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      const res = await request(app).get("/p1/intelligence/memory");
      expect(res.status).toBe(200);
      expect(res.body.memory).toBeNull();
    });

    it("builds memory from messages when none is cached", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({
        id: "p1",
        name: "Demo",
        messages: [{ role: "user", content: "hi", timestamp: 1 }],
      } as any);
      vi.mocked(smartContextService.updateProjectMemory).mockReturnValue({ keyDecisions: [] } as any);
      const res = await request(app).get("/p1/intelligence/memory");
      expect(res.status).toBe(200);
      expect(smartContextService.updateProjectMemory).toHaveBeenCalled();
      expect(res.body.memory).toEqual({ keyDecisions: [] });
    });

    it("returns the cached memory when present", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      vi.mocked(smartContextService.getProjectMemory).mockReturnValue({ keyDecisions: [1] } as any);
      const res = await request(app).get("/p1/intelligence/memory");
      expect(res.status).toBe(200);
      expect(res.body.memory).toEqual({ keyDecisions: [1] });
    });
  });

  describe("GET /:id/intelligence/patterns", () => {
    it("returns 404 when the project does not exist", async () => {
      vi.mocked(storage.getProject).mockResolvedValue(undefined as any);
      const res = await request(app).get("/missing/intelligence/patterns");
      expect(res.status).toBe(404);
    });

    it("returns feedback and review patterns with stats", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({ id: "p1", name: "Demo" } as any);
      vi.mocked(feedbackLearningService.getProjectPatterns).mockReturnValue([
        { id: "f1", category: "style", pattern: "a", replacement: "b", frequency: 2, confidence: 0.5 },
      ] as any);
      vi.mocked(reviewLearningService.getLearnings).mockReturnValue({
        totalReviews: 4,
        averageScore: 87.4,
        patterns: [
          { category: "perf", description: "slow", frequency: 1, severity: "low", avoidInstruction: "do x" },
        ],
      } as any);
      const res = await request(app).get("/p1/intelligence/patterns");
      expect(res.status).toBe(200);
      expect(res.body.feedbackPatterns[0].confidence).toBe(50);
      expect(res.body.reviewPatterns[0].category).toBe("perf");
      expect(res.body.stats.totalReviews).toBe(4);
      expect(res.body.stats.averageReviewScore).toBe(87);
    });
  });

  describe("POST /:id/intelligence/learn", () => {
    it("returns 404 when the project does not exist", async () => {
      vi.mocked(storage.getProject).mockResolvedValue(undefined as any);
      const res = await request(app).post("/missing/intelligence/learn");
      expect(res.status).toBe(404);
    });

    it("learns from history and returns a summary", async () => {
      vi.mocked(storage.getProject).mockResolvedValue({
        id: "p1",
        name: "Demo",
        messages: [{ role: "user", content: "hi", timestamp: 1 }],
      } as any);
      vi.mocked(smartContextService.getProjectMemory).mockReturnValue({ keyDecisions: [1, 2] } as any);
      vi.mocked(reviewLearningService.getLearnings).mockReturnValue({
        totalReviews: 1,
        averageScore: 90,
        patterns: [{ category: "x" }],
      } as any);
      const res = await request(app).post("/p1/intelligence/learn");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.summary.memoryBuilt).toBe(true);
      expect(res.body.summary.keyDecisions).toBe(2);
      expect(res.body.summary.reviewPatternsLearned).toBe(1);
      expect(reviewLearningService.loadFromHistory).toHaveBeenCalledWith("p1");
    });
  });
});
