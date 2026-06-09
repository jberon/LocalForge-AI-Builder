import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import express, { type Express } from "express";
import http from "http";

vi.mock("../lib/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mockStorage = {
  getProject: vi.fn(),
  createCodeReview: vi.fn(),
  updateCodeReview: vi.fn(),
  getCodeReview: vi.fn(),
  getCodeReviewsForProject: vi.fn(),
  updateProject: vi.fn(),
};

vi.mock("../storage", () => ({ storage: mockStorage }));

const mockCreate = vi.fn();
const mockClient = { chat: { completions: { create: mockCreate } } };

vi.mock("../lib/review-client", () => ({
  getReviewClient: vi.fn(),
}));

import { getReviewClient } from "../lib/review-client";

const mockGetReviewClient = getReviewClient as Mock;

let app: Express;
let server: http.Server;
let baseUrl: string;

async function setup() {
  const mod = await import("./review");
  app = express();
  app.use(express.json());
  app.use("/api/projects", mod.default);
  return new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr !== "string") {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
}

async function teardown() {
  return new Promise<void>((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
}

describe("Review Routes", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockGetReviewClient.mockReturnValue(null);
    await setup();
  });

  afterEach(async () => {
    await teardown();
  });

  describe("POST /api/projects/:id/review", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);
      const res = await fetch(`${baseUrl}/api/projects/nonexistent/review`, { method: "POST" });
      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toBe("Project not found");
    });

    it("returns 400 when project has no generated code", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: null });
      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("No generated code to review. Build an app first.");
    });

    it("returns 400 when project has empty/whitespace generated code", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "   " });
      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("No generated code to review. Build an app first.");
    });

    it("returns 400 when no cloud LLM is configured", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "const x = 1;" });
      mockGetReviewClient.mockReturnValue(null);
      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain("No cloud LLM configured");
    });

    it("streams SSE events for a successful review", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      const mockReview = {
        id: "rev-1", projectId: "p1", status: "pending", provider: "replit",
        model: "gpt-4o-mini", findings: [], summary: null, score: null,
        codeSnippetReviewed: null, createdAt: Date.now(), completedAt: null, errorMessage: null,
      };
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", description: "desc", generatedCode: "function App() { return <div>Hello</div>; }" });
      mockStorage.createCodeReview.mockResolvedValue(mockReview);
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ ...mockReview, ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{
          message: {
            content: JSON.stringify({
              findings: [
                { severity: "suggestion", category: "best-practice", title: "Use JSX", description: "Better readability", autoFixAvailable: true, suggestion: "return <div/>;" },
              ],
              summary: "Good code",
              score: 85,
            }),
          },
        }],
      });

      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/event-stream");

      const body = await res.text();
      expect(body).toContain("event: review_started");
      expect(body).toContain("event: review_progress");
      expect(body).toContain("event: review_complete");
      expect(body).toContain('"stage":"analyzing"');
      expect(body).toContain('"stage":"parsing"');

      expect(mockStorage.createCodeReview).toHaveBeenCalledWith("p1", "replit", "gpt-4o-mini");
      expect(mockStorage.updateCodeReview).toHaveBeenCalledWith("rev-1", { status: "running" });
    });

    it("streams SSE via cloud provider", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "openai", model: "gpt-4" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", description: null, generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-2", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-2", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ findings: [], summary: "Clean", score: 95 }) } }],
      });

      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain("event: review_complete");
      expect(mockStorage.createCodeReview).toHaveBeenCalledWith("p1", "openai", "gpt-4");
    });

    it("truncates code longer than 15000 characters", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      const longCode = "x".repeat(20000);
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: longCode });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-3", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-3", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ findings: [], summary: "OK", score: 70 }) } }],
      });

      await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });

      const createCall = mockCreate.mock.calls[0][0];
      const userContent = createCall.messages[1].content;
      expect(userContent).toContain("// ... (truncated for review)");
      expect(userContent.length).toBeLessThan(longCode.length);
    });

    it("sends review_error SSE when AI returns empty response", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-4", projectId: "p1" });
      mockStorage.updateCodeReview.mockResolvedValue({ id: "rev-4" });
      mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });

      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      const body = await res.text();
      expect(body).toContain("event: review_error");
      expect(body).toContain("Empty response from AI model");
      expect(mockStorage.updateCodeReview).toHaveBeenCalledWith("rev-4", expect.objectContaining({
        status: "failed", errorMessage: "Empty response from AI model",
      }));
    });

    it("sends review_error SSE when AI returns invalid JSON", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-5", projectId: "p1" });
      mockStorage.updateCodeReview.mockResolvedValue({ id: "rev-5" });
      mockCreate.mockResolvedValue({ choices: [{ message: { content: "not valid json {{{" } }] });

      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      const body = await res.text();
      expect(body).toContain("event: review_error");
      expect(body).toContain("Failed to parse AI review response");
    });

    it("sends review_error SSE when LLM call throws", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-6", projectId: "p1" });
      mockStorage.updateCodeReview.mockResolvedValue({ id: "rev-6" });
      mockCreate.mockRejectedValue(new Error("API rate limited"));

      const res = await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      const body = await res.text();
      expect(body).toContain("event: review_error");
      expect(body).toContain("API rate limited");
    });

    it("clamps score between 0 and 100", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-7", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-7", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ findings: [], summary: "OK", score: 150 }) } }],
      });

      await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(mockStorage.updateCodeReview).toHaveBeenCalledWith("rev-7", expect.objectContaining({ score: 100 }));
    });

    it("assigns UUIDs to findings and defaults missing fields", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-8", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-8", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{
          message: {
            content: JSON.stringify({
              findings: [{ title: "Test" }, {}],
              summary: "", score: 50,
            }),
          },
        }],
      });

      await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });

      const updateCall = (mockStorage.updateCodeReview as Mock).mock.calls.find(
        (c: any[]) => c[1].findings
      );
      expect(updateCall).toBeDefined();
      const findings = updateCall![1].findings;
      expect(findings).toHaveLength(2);
      expect(findings[0].id).toBeDefined();
      expect(findings[0].severity).toBe("suggestion");
      expect(findings[0].category).toBe("best-practice");
      expect(findings[0].title).toBe("Test");
      expect(findings[1].title).toBe("Untitled finding");
      expect(findings[1].autoFixAvailable).toBe(false);
    });

    it("handles non-numeric score from AI gracefully", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "Test", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-9", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-9", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ findings: [], summary: "OK", score: "high" }) } }],
      });

      await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });
      expect(mockStorage.updateCodeReview).toHaveBeenCalledWith("rev-9", expect.objectContaining({ score: null }));
    });

    it("includes project name and description in AI prompt", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getProject.mockResolvedValue({ id: "p1", name: "MyApp", description: "A cool app", generatedCode: "const x = 1;" });
      mockStorage.createCodeReview.mockResolvedValue({ id: "rev-10", projectId: "p1" });
      mockStorage.updateCodeReview.mockImplementation(async (_id: string, updates: any) => ({ id: "rev-10", ...updates }));
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ findings: [], summary: "OK", score: 80 }) } }],
      });

      await fetch(`${baseUrl}/api/projects/p1/review`, { method: "POST" });

      const aiCall = mockCreate.mock.calls[0][0];
      expect(aiCall.messages[1].content).toContain("MyApp");
      expect(aiCall.messages[1].content).toContain("A cool app");
    });
  });

  describe("GET /api/projects/:id/reviews", () => {
    it("returns 404 when project not found", async () => {
      mockStorage.getProject.mockResolvedValue(null);
      const res = await fetch(`${baseUrl}/api/projects/nonexistent/reviews`);
      expect(res.status).toBe(404);
    });

    it("returns reviews for a project", async () => {
      const reviews = [
        { id: "r1", projectId: "p1", status: "completed", score: 85 },
        { id: "r2", projectId: "p1", status: "failed" },
      ];
      mockStorage.getProject.mockResolvedValue({ id: "p1" });
      mockStorage.getCodeReviewsForProject.mockResolvedValue(reviews);
      const res = await fetch(`${baseUrl}/api/projects/p1/reviews`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual(reviews);
      expect(mockStorage.getCodeReviewsForProject).toHaveBeenCalledWith("p1");
    });

    it("returns empty array when no reviews exist", async () => {
      mockStorage.getProject.mockResolvedValue({ id: "p1" });
      mockStorage.getCodeReviewsForProject.mockResolvedValue([]);
      const res = await fetch(`${baseUrl}/api/projects/p1/reviews`);
      const body = await res.json();
      expect(body).toEqual([]);
    });
  });

  describe("GET /api/projects/:id/review/:reviewId", () => {
    it("returns 404 when review not found", async () => {
      mockStorage.getCodeReview.mockResolvedValue(undefined);
      const res = await fetch(`${baseUrl}/api/projects/p1/review/nope`);
      expect(res.status).toBe(404);
    });

    it("returns 404 when review belongs to different project", async () => {
      mockStorage.getCodeReview.mockResolvedValue({ id: "r1", projectId: "other-project" });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1`);
      expect(res.status).toBe(404);
    });

    it("returns review when found and matches project", async () => {
      const review = { id: "r1", projectId: "p1", status: "completed", score: 90 };
      mockStorage.getCodeReview.mockResolvedValue(review);
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual(review);
    });
  });

  describe("POST /api/projects/:id/review/:reviewId/autofix", () => {
    it("returns 400 when findingId is missing", async () => {
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("findingId is required");
    });

    it("returns 404 when review not found", async () => {
      mockStorage.getCodeReview.mockResolvedValue(undefined);
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 404 when review belongs to different project", async () => {
      mockStorage.getCodeReview.mockResolvedValue({ id: "r1", projectId: "other", findings: [] });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 404 when finding not found in review", async () => {
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f-other", autoFixAvailable: true, suggestion: "fix" }],
      });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 400 when finding has no autofix available", async () => {
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: false, suggestion: null }],
      });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("No auto-fix available for this finding");
    });

    it("returns 400 when project has no generated code", async () => {
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: true, suggestion: "fix code" }],
      });
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: null });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("Project has no generated code");
    });

    it("returns 400 when no cloud LLM is configured for autofix", async () => {
      mockGetReviewClient.mockReturnValue(null);
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: true, suggestion: "fix code", title: "Bug", description: "desc" }],
      });
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "const x = 1;" });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("No cloud LLM configured");
    });

    it("returns 500 when AI returns empty fix", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: true, suggestion: "fix code", title: "Bug", description: "desc" }],
      });
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "const x = 1;" });
      mockCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBe("Failed to generate fix");
    });

    it("applies autofix successfully", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: true, suggestion: "use let", title: "Use let", description: "Better scoping" }],
      });
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "var x = 1;" });
      mockCreate.mockResolvedValue({ choices: [{ message: { content: "let x = 1;" } }] });
      mockStorage.updateProject.mockResolvedValue({ id: "p1", generatedCode: "let x = 1;" });
      const res = await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ success: true, findingId: "f1", fixApplied: true });
      expect(mockStorage.updateProject).toHaveBeenCalledWith("p1", { generatedCode: "let x = 1;" });
    });

    it("sends correct prompt to AI for autofix", async () => {
      mockGetReviewClient.mockReturnValue({ client: mockClient, provider: "replit", model: "gpt-4o-mini" });
      mockStorage.getCodeReview.mockResolvedValue({
        id: "r1", projectId: "p1",
        findings: [{ id: "f1", autoFixAvailable: true, suggestion: "use const", title: "Use const", description: "Immutable binding" }],
      });
      mockStorage.getProject.mockResolvedValue({ id: "p1", generatedCode: "let x = 1;" });
      mockCreate.mockResolvedValue({ choices: [{ message: { content: "const x = 1;" } }] });
      mockStorage.updateProject.mockResolvedValue({});
      await fetch(`${baseUrl}/api/projects/p1/review/r1/autofix`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingId: "f1" }),
      });

      const aiCall = mockCreate.mock.calls[0][0];
      expect(aiCall.messages[0].content).toContain("code fixer");
      expect(aiCall.messages[1].content).toContain("Use const");
      expect(aiCall.messages[1].content).toContain("use const");
      expect(aiCall.messages[1].content).toContain("let x = 1;");
    });
  });
});
