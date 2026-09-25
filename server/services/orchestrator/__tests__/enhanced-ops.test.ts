import { describe, it, expect, vi, beforeEach } from "vitest";
import { decomposeRequest, recordToMemory, runEnhancedAutoFix, runUIUXAnalysis, runRefactoringPass, getProjectContext } from "../enhanced-ops";

vi.mock("../../task-decomposition.service", () => ({
  taskDecompositionService: {
    decomposePrompt: vi.fn(),
  },
}));

vi.mock("../../project-memory.service", () => ({
  projectMemoryService: {
    recordFileMetadata: vi.fn(),
    recordDecision: vi.fn(),
    recordChange: vi.fn(),
    getContextForGeneration: vi.fn(),
  },
}));

vi.mock("../../code-runner.service", () => ({
  codeRunnerService: {
    runTypeCheck: vi.fn(),
  },
}));

vi.mock("../../unified-autofix.service", () => ({
  unifiedAutoFixService: {
    startAutoFixSession: vi.fn(),
    runFixLoop: vi.fn(),
  },
}));

vi.mock("../../refactoring-agent.service", () => ({
  refactoringAgentService: {
    refactorProject: vi.fn(),
  },
}));

vi.mock("../../runtime-feedback.service", () => ({
  runtimeFeedbackService: {
    startSession: vi.fn(),
    getUnhandledErrors: vi.fn().mockReturnValue([]),
    formatErrorsForLLM: vi.fn(),
  },
}));

vi.mock("../../uiux-agent.service", () => ({
  uiuxAgentService: {
    analyzeFiles: vi.fn(),
  },
}));

vi.mock("../../../lib/logger", () => ({
  default: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@shared/schema", () => ({
  CORE_DREAM_TEAM: [{ id: "sam", name: "Sam" }],
}));

import { taskDecompositionService } from "../../task-decomposition.service";
import { projectMemoryService } from "../../project-memory.service";
import { unifiedAutoFixService } from "../../unified-autofix.service";
import { uiuxAgentService } from "../../uiux-agent.service";
import { refactoringAgentService } from "../../refactoring-agent.service";

describe("decomposeRequest", () => {
  const emit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when projectId is undefined", async () => {
    const result = await decomposeRequest(undefined, emit, "test request");
    expect(result).toBeNull();
  });

  it("decomposes request and emits phase_change event", async () => {
    const mockTask = { subtasks: [{ id: "1" }, { id: "2" }] };
    vi.mocked(taskDecompositionService.decomposePrompt).mockResolvedValue(mockTask as any);

    const result = await decomposeRequest("proj-1", emit, "build a todo app");
    expect(result).toEqual(mockTask);
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({
      type: "phase_change",
      phase: "planning",
    }));
  });

  it("passes existingCode as context when provided", async () => {
    const mockTask = { subtasks: [] };
    vi.mocked(taskDecompositionService.decomposePrompt).mockResolvedValue(mockTask as any);

    await decomposeRequest("proj-1", emit, "fix this", "const x = 1;");
    expect(taskDecompositionService.decomposePrompt).toHaveBeenCalledWith(
      "proj-1",
      "fix this",
      { existingCode: "const x = 1;" }
    );
  });

  it("returns null on error", async () => {
    vi.mocked(taskDecompositionService.decomposePrompt).mockRejectedValue(new Error("fail"));
    const result = await decomposeRequest("proj-1", emit, "test");
    expect(result).toBeNull();
  });
});

describe("recordToMemory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns early when projectId is undefined", async () => {
    await recordToMemory(undefined, []);
    expect(projectMemoryService.recordFileMetadata).not.toHaveBeenCalled();
  });

  it("records file metadata for each file", async () => {
    vi.mocked(projectMemoryService.recordFileMetadata).mockResolvedValue(undefined);
    vi.mocked(projectMemoryService.recordChange).mockImplementation(async () => undefined as never);

    await recordToMemory("proj-1", [
      { path: "src/App.tsx", purpose: "main component", content: "line1\nline2" },
    ]);
    expect(projectMemoryService.recordFileMetadata).toHaveBeenCalledWith(
      "proj-1",
      "src/App.tsx",
      expect.objectContaining({ purpose: "main component", linesOfCode: 2 })
    );
  });

  it("records a decision when provided", async () => {
    vi.mocked(projectMemoryService.recordFileMetadata).mockResolvedValue(undefined);
    vi.mocked(projectMemoryService.recordDecision).mockImplementation(async () => undefined as never);
    vi.mocked(projectMemoryService.recordChange).mockImplementation(async () => undefined as never);

    await recordToMemory("proj-1", [], {
      category: "architecture",
      title: "Use React",
      description: "Using React for frontend",
      rationale: "Popular framework",
    });
    expect(projectMemoryService.recordDecision).toHaveBeenCalled();
  });

  it("handles errors gracefully", async () => {
    vi.mocked(projectMemoryService.recordFileMetadata).mockRejectedValue(new Error("fail"));
    await expect(recordToMemory("proj-1", [{ path: "x.ts", purpose: "test" }])).resolves.toBeUndefined();
  });
});

describe("runEnhancedAutoFix", () => {
  const emit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns success with original code when projectId is undefined", async () => {
    const result = await runEnhancedAutoFix(undefined, "code", 3, emit);
    expect(result).toEqual({ success: true, fixedCode: "code" });
  });

  it("runs auto-fix session successfully", async () => {
    vi.mocked(unifiedAutoFixService.startAutoFixSession).mockResolvedValue({ id: "session-1" } as any);
    vi.mocked(unifiedAutoFixService.runFixLoop).mockResolvedValue({ status: "completed" } as any);

    const result = await runEnhancedAutoFix("proj-1", "code", 3, emit);
    expect(result.success).toBe(true);
    expect(result.session).toBeDefined();
  });

  it("returns failure on error", async () => {
    vi.mocked(unifiedAutoFixService.startAutoFixSession).mockRejectedValue(new Error("fail"));
    const result = await runEnhancedAutoFix("proj-1", "code", 3, emit);
    expect(result.success).toBe(false);
    expect(result.fixedCode).toBe("code");
  });
});

describe("runUIUXAnalysis", () => {
  const emit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when projectId is undefined", async () => {
    const result = await runUIUXAnalysis(undefined, [], emit);
    expect(result).toBeNull();
  });

  it("returns null when files array is empty", async () => {
    const result = await runUIUXAnalysis("proj-1", [], emit);
    expect(result).toBeNull();
  });

  it("returns null when no frontend files exist", async () => {
    const result = await runUIUXAnalysis("proj-1", [{ path: "server.ts", content: "code" }], emit);
    expect(result).toBeNull();
  });

  it("analyzes frontend files and returns grade", async () => {
    vi.mocked(uiuxAgentService.analyzeFiles).mockResolvedValue({
      score: 85,
      issuesFound: [{ suggestion: "Fix contrast" }],
    } as any);

    const result = await runUIUXAnalysis("proj-1", [{ path: "App.tsx", content: "code" }], emit);
    expect(result).toEqual({
      score: "B",
      issues: 1,
      suggestions: ["Fix contrast"],
    });
  });

  it("returns null on error", async () => {
    vi.mocked(uiuxAgentService.analyzeFiles).mockRejectedValue(new Error("fail"));
    const result = await runUIUXAnalysis("proj-1", [{ path: "App.tsx", content: "code" }], emit);
    expect(result).toBeNull();
  });
});

describe("runRefactoringPass", () => {
  const emit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when projectId is undefined", async () => {
    const result = await runRefactoringPass(undefined, [], emit);
    expect(result).toBeNull();
  });

  it("returns null when files array is empty", async () => {
    const result = await runRefactoringPass("proj-1", [], emit);
    expect(result).toBeNull();
  });

  it("runs refactoring analysis and returns result", async () => {
    vi.mocked(refactoringAgentService.refactorProject).mockResolvedValue({
      totalMetrics: { filesAnalyzed: 2, issuesFound: 3 },
    } as any);

    const result = await runRefactoringPass("proj-1", [{ path: "app.ts", content: "code" }], emit);
    expect(result).toBeDefined();
    expect(result?.success).toBe(true);
    expect(result?.summary).toContain("2 files");
  });

  it("returns null on error", async () => {
    vi.mocked(refactoringAgentService.refactorProject).mockRejectedValue(new Error("fail"));
    const result = await runRefactoringPass("proj-1", [{ path: "app.ts", content: "code" }], emit);
    expect(result).toBeNull();
  });
});

describe("getProjectContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when projectId is undefined", async () => {
    const result = await getProjectContext(undefined);
    expect(result).toBeNull();
  });

  it("returns project context", async () => {
    vi.mocked(projectMemoryService.getContextForGeneration).mockResolvedValue({
      summary: "A test project",
      conventions: [{ name: "camelCase", description: "Use camelCase" }],
      recentDecisions: [{ title: "Use React", description: "For UI" }],
      fileStructure: "src/\n  App.tsx",
    } as any);

    const result = await getProjectContext("proj-1");
    expect(result).toEqual({
      summary: "A test project",
      conventions: [{ name: "camelCase", description: "Use camelCase" }],
      recentDecisions: [{ title: "Use React", description: "For UI" }],
      fileStructure: "src/\n  App.tsx",
    });
  });

  it("returns null on error", async () => {
    vi.mocked(projectMemoryService.getContextForGeneration).mockRejectedValue(new Error("fail"));
    const result = await getProjectContext("proj-1");
    expect(result).toBeNull();
  });
});
