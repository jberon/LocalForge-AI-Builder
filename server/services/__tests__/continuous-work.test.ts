import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), unregister: vi.fn() },
}));
vi.mock("../../db", () => ({ db: null }));

const getProjectMock = vi.fn();
const updateProjectMock = vi.fn();
vi.mock("../../storage", () => ({
  storage: {
    getProject: (...args: unknown[]) => getProjectMock(...args),
    updateProject: (...args: unknown[]) => updateProjectMock(...args),
  },
}));

vi.mock("../../llm-client", () => ({
  getActiveLLMClient: vi.fn(() => ({
    chat: { completions: { create: vi.fn(async () => ({ choices: [{ message: { content: "{}" } }] })) } },
  })),
  LLM_DEFAULTS: { model: "test", temperature: 0.7, maxTokens: 1000 },
}));

import { continuousWorkService } from "../continuous-work.service";
import { afterEach } from "vitest";

type Svc = typeof continuousWorkService;

describe("ContinuousWorkService", () => {
  let svc: Svc;
  let originalRunLoop: unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    svc = continuousWorkService;
    const internal = svc as unknown as {
      sessions: Map<string, unknown>;
      abortControllers: Map<string, unknown>;
      sseConnections: Map<string, unknown>;
      runLoop: () => Promise<void>;
    };
    internal.sessions.clear();
    internal.abortControllers.clear();
    internal.sseConnections.clear();
    originalRunLoop = internal.runLoop;
    internal.runLoop = vi.fn(async () => {});
  });

  afterEach(() => {
    const internal = svc as unknown as {
      sessions: Map<string, unknown>;
      abortControllers: Map<string, unknown>;
      sseConnections: Map<string, unknown>;
      runLoop: unknown;
    };
    internal.sessions.clear();
    internal.abortControllers.clear();
    internal.sseConnections.clear();
    internal.runLoop = originalRunLoop;
  });

  describe("getSession", () => {
    it("returns undefined when no session exists", () => {
      expect(svc.getSession("p1")).toBeUndefined();
    });
  });

  describe("startSession", () => {
    it("throws when project not found", async () => {
      getProjectMock.mockResolvedValueOnce(null);
      await expect(svc.startSession("missing")).rejects.toThrow("Project not found");
    });

    it("creates a planning session with default config", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1", name: "P" });
      const session = await svc.startSession("p1");
      expect(session.phase).toBe("planning");
      expect(session.iteration).toBe(0);
      expect(session.config.pace).toBe("balanced");
      expect(session.config.focusAreas).toContain("features");
      expect(session.config.maxIterations).toBeNull();
    });

    it("respects user-provided config overrides", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1" });
      const session = await svc.startSession("p1", {
        focusAreas: ["testing"],
        pace: "fast",
        maxIterations: 5,
      });
      expect(session.config.focusAreas).toEqual(["testing"]);
      expect(session.config.pace).toBe("fast");
      expect(session.config.maxIterations).toBe(5);
    });

    it("throws when an active session already exists", async () => {
      getProjectMock.mockResolvedValue({ id: "p1" });
      await svc.startSession("p1");
      await expect(svc.startSession("p1")).rejects.toThrow(/already active/);
    });

    it("allows starting again when previous session is paused", async () => {
      getProjectMock.mockResolvedValue({ id: "p1" });
      await svc.startSession("p1");
      svc.pauseSession("p1");
      const next = await svc.startSession("p1");
      expect(next.phase).toBe("planning");
    });
  });

  describe("pauseSession", () => {
    it("returns undefined when no session exists", () => {
      expect(svc.pauseSession("nope")).toBeUndefined();
    });

    it("marks an active session as paused", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1" });
      await svc.startSession("p1");
      const paused = svc.pauseSession("p1");
      expect(paused?.phase).toBe("paused");
    });
  });

  describe("resumeSession", () => {
    it("returns undefined for non-existent session", () => {
      expect(svc.resumeSession("nope")).toBeUndefined();
    });

    it("returns undefined when session is not paused", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1" });
      await svc.startSession("p1");
      expect(svc.resumeSession("p1")).toBeUndefined();
    });

    it("resumes a paused session back to planning", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1" });
      await svc.startSession("p1");
      svc.pauseSession("p1");
      const resumed = svc.resumeSession("p1");
      expect(resumed?.phase).toBe("planning");
    });
  });

  describe("stopSession", () => {
    it("returns undefined when no session exists", () => {
      expect(svc.stopSession("nope")).toBeUndefined();
    });

    it("removes session and returns final state", async () => {
      getProjectMock.mockResolvedValueOnce({ id: "p1" });
      await svc.startSession("p1");
      const result = svc.stopSession("p1");
      expect(result?.phase).toBe("idle");
      expect(svc.getSession("p1")).toBeUndefined();
    });
  });

  describe("destroy", () => {
    it("stops all active sessions", async () => {
      getProjectMock.mockResolvedValue({ id: "p1" });
      await svc.startSession("p1");
      await svc.startSession("p2");
      svc.destroy();
      expect(svc.getSession("p1")).toBeUndefined();
      expect(svc.getSession("p2")).toBeUndefined();
    });
  });

  describe("runDocumentPhase quality gate", () => {
    type DocSession = {
      config: { focusAreas: string[] };
      phase: string;
      iteration: number;
      workLog: Array<{ action: string; result: string }>;
      _lastValidationScore?: number;
    };

    function makeSession(overrides: Partial<DocSession>): DocSession {
      return {
        config: { focusAreas: ["documentation"] },
        phase: "validating",
        iteration: 3,
        workLog: [],
        ...overrides,
      };
    }

    it("skips documentation when validation score is below threshold", async () => {
      getProjectMock.mockResolvedValue({ id: "p1", name: "P", generatedCode: "x".repeat(200) });
      const internal = svc as unknown as {
        runDocumentPhase: (p: string, s: DocSession, sig: AbortSignal) => Promise<void>;
      };
      const session = makeSession({ _lastValidationScore: 3 });
      await internal.runDocumentPhase("p1", session, new AbortController().signal);

      expect(updateProjectMock).not.toHaveBeenCalled();
      const skipped = session.workLog.find(e => e.result.includes("Code quality too low"));
      expect(skipped).toBeTruthy();
    });

    it("does not block documentation when the validation score is healthy", async () => {
      getProjectMock.mockResolvedValue({ id: "p1", name: "P", generatedCode: "x".repeat(200) });
      const internal = svc as unknown as {
        runDocumentPhase: (p: string, s: DocSession, sig: AbortSignal) => Promise<void>;
      };
      const session = makeSession({ _lastValidationScore: 8, iteration: 1 });
      await internal.runDocumentPhase("p1", session, new AbortController().signal);

      const blocked = session.workLog.find(e => e.result.includes("Code quality too low"));
      expect(blocked).toBeFalsy();
    });
  });
});
