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
  createSSEConnection: vi.fn(() => ({
    sendData: vi.fn(),
    send: vi.fn(),
    close: vi.fn(),
    isConnected: vi.fn(() => true),
    onClose: vi.fn(),
  })),
  sseConnectionManager: { getStats: vi.fn() },
}));

const mockStorage = {
  getProject: vi.fn(),
  updateProject: vi.fn(),
  addMessage: vi.fn(),
};

vi.mock("../../storage", () => ({
  storage: mockStorage,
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

vi.mock("../../code-generator", () => ({
  generateFullStackProject: vi.fn(),
}));

vi.mock("../../generators/validator", () => ({
  validateGeneratedCode: vi.fn(),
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

describe("Generation Index - Utility Functions", () => {
  let validateCodeSyntax: typeof import("../generation/index").validateCodeSyntax;
  let isValidCodeResponse: typeof import("../generation/index").isValidCodeResponse;
  let extractCodeFromLLMResponse: typeof import("../generation/index").extractCodeFromLLMResponse;
  let extractLLMLimitations: typeof import("../generation/index").extractLLMLimitations;
  let getModelForPhase: typeof import("../generation/index").getModelForPhase;

  beforeEach(async () => {
    vi.clearAllMocks();
    const mod = await import("../generation/index");
    validateCodeSyntax = mod.validateCodeSyntax;
    isValidCodeResponse = mod.isValidCodeResponse;
    extractCodeFromLLMResponse = mod.extractCodeFromLLMResponse;
    extractLLMLimitations = mod.extractLLMLimitations;
    getModelForPhase = mod.getModelForPhase;
  });

  describe("validateCodeSyntax", () => {
    it("returns valid for balanced code", () => {
      const result = validateCodeSyntax("function App() { return (<div>Hello</div>); }");
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("detects mismatched braces", () => {
      const result = validateCodeSyntax("function App() { return (<div>Hello</div>);");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("braces"))).toBe(true);
    });

    it("detects mismatched parentheses", () => {
      const result = validateCodeSyntax("function App() { return ((<div>Hello</div>); }");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("parentheses"))).toBe(true);
    });

    it("detects mismatched brackets", () => {
      const result = validateCodeSyntax("const arr = [1, 2, 3;");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("brackets"))).toBe(true);
    });

    it("detects truncated code ending with comma", () => {
      const result = validateCodeSyntax("const x = { a: 1,");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("truncated"))).toBe(true);
    });

    it("detects truncated code ending with open paren", () => {
      const result = validateCodeSyntax("function test(");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("truncated"))).toBe(true);
    });

    it("detects truncated code ending with open brace", () => {
      const result = validateCodeSyntax("function test() {");
      expect(result.valid).toBe(false);
    });

    it("detects code ending with comment as truncated", () => {
      const result = validateCodeSyntax("const x = 1;\n// todo");
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("truncated"))).toBe(true);
    });

    it("checks for render call when requireRenderCall is true", () => {
      const result = validateCodeSyntax("const [count, setCount] = useState(0);", { requireRenderCall: true });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e: string) => e.includes("render call"))).toBe(true);
    });

    it("passes when render call exists and required", () => {
      const code = "const [count, setCount] = useState(0);\nReactDOM.createRoot(document.getElementById('root')).render(<App />);";
      const result = validateCodeSyntax(code, { requireRenderCall: true });
      expect(result.errors.some((e: string) => e.includes("render call"))).toBe(false);
    });
  });

  describe("isValidCodeResponse", () => {
    it("returns false for empty string", () => {
      expect(isValidCodeResponse("")).toBe(false);
    });

    it("returns false for short string", () => {
      expect(isValidCodeResponse("hello world")).toBe(false);
    });

    it("returns true for code with function declaration", () => {
      const code = "function App() { return <div>Hello World from my application</div>; }";
      expect(isValidCodeResponse(code)).toBe(true);
    });

    it("returns true for code with const declaration and JSX", () => {
      const code = "const App = () => { return <div className='app'>Hello World Application Content</div>; };";
      expect(isValidCodeResponse(code)).toBe(true);
    });

    it("returns true for code with import/export", () => {
      const code = 'import React from "react";\nexport default function App() { return <div>Content</div>; }';
      expect(isValidCodeResponse(code)).toBe(true);
    });

    it("returns false for natural language text", () => {
      const text = "This is a paragraph. It has sentences. Each sentence ends with a period. The text continues. More text here. Another sentence. Yet another one. And more.";
      expect(isValidCodeResponse(text)).toBe(false);
    });
  });

  describe("extractCodeFromLLMResponse", () => {
    it("returns empty string for empty input", () => {
      expect(extractCodeFromLLMResponse("")).toBe("");
    });

    it("extracts code from markdown fence", () => {
      const input = "Here is the code:\n```jsx\nfunction App() { return <div>Hello</div>; }\n```\nEnjoy!";
      const result = extractCodeFromLLMResponse(input);
      expect(result).toBe("function App() { return <div>Hello</div>; }");
    });

    it("extracts code from typescript fence", () => {
      const input = '```typescript\nimport { useState } from "react";\nconst x = 1;\n```';
      const result = extractCodeFromLLMResponse(input);
      expect(result).toContain("import");
    });

    it("returns code with indicators when no fences", () => {
      const input = 'function App() { return <div className="test">Hello World Content Here</div>; }';
      const result = extractCodeFromLLMResponse(input);
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("extractLLMLimitations", () => {
    it("returns code unchanged when no limitations present", () => {
      const code = "function App() { return <div>Hello</div>; }";
      const result = extractLLMLimitations(code);
      expect(result.cleanedCode).toBe(code);
      expect(result.limitations).toHaveLength(0);
    });
  });

  describe("getModelForPhase", () => {
    it("returns planner model when useDualModels and phase is planner", () => {
      const settings = {
        endpoint: "http://localhost:1234/v1",
        model: "default-model",
        temperature: 0.7,
        useDualModels: true,
        plannerModel: "planner-model",
        plannerTemperature: 0.3,
        builderModel: "builder-model",
        builderTemperature: 0.5,
        webSearchEnabled: false,
        serperApiKey: "",
        productionMode: true,
        performanceProfile: "balanced" as const,
      };
      const result = getModelForPhase(settings, "planner");
      expect(result.model).toBe("planner-model");
      expect(result.temperature).toBe(0.3);
    });

    it("returns builder model when useDualModels and phase is builder", () => {
      const settings = {
        endpoint: "http://localhost:1234/v1",
        model: "default-model",
        temperature: 0.7,
        useDualModels: true,
        plannerModel: "planner-model",
        plannerTemperature: 0.3,
        builderModel: "builder-model",
        builderTemperature: 0.5,
        webSearchEnabled: false,
        serperApiKey: "",
        productionMode: true,
        performanceProfile: "balanced" as const,
      };
      const result = getModelForPhase(settings, "builder");
      expect(result.model).toBe("builder-model");
      expect(result.temperature).toBe(0.5);
    });

    it("returns default model when useDualModels is false", () => {
      const settings = {
        endpoint: "http://localhost:1234/v1",
        model: "default-model",
        temperature: 0.7,
        useDualModels: false,
        plannerModel: "planner-model",
        plannerTemperature: 0.3,
        builderModel: "builder-model",
        builderTemperature: 0.5,
        webSearchEnabled: false,
        serperApiKey: "",
        productionMode: true,
        performanceProfile: "balanced" as const,
      };
      const result = getModelForPhase(settings, "planner");
      expect(result.model).toBe("default-model");
      expect(result.temperature).toBe(0.7);
    });

    it("falls back to default model when planner model is empty", () => {
      const settings = {
        endpoint: "http://localhost:1234/v1",
        model: "fallback-model",
        temperature: 0.7,
        useDualModels: true,
        plannerModel: "",
        plannerTemperature: 0.3,
        builderModel: "",
        builderTemperature: 0.5,
        webSearchEnabled: false,
        serperApiKey: "",
        productionMode: true,
        performanceProfile: "balanced" as const,
      };
      const result = getModelForPhase(settings, "planner");
      expect(result.model).toBe("fallback-model");
    });
  });
});

describe("Generation Index - Router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exports a default router", async () => {
    const mod = await import("../generation/index");
    expect(mod.default).toBeDefined();
    expect(mod.default.stack).toBeDefined();
  });

  it("exports constants and utility functions", async () => {
    const mod = await import("../generation/index");
    expect(mod.MAX_AUTO_RETRY).toBe(2);
    expect(mod.PLANNING_SYSTEM_PROMPT).toBeDefined();
    expect(mod.ERROR_FIX_SYSTEM_PROMPT).toBeDefined();
    expect(typeof mod.validateCodeSyntax).toBe("function");
    expect(typeof mod.isValidCodeResponse).toBe("function");
    expect(typeof mod.extractCodeFromLLMResponse).toBe("function");
    expect(typeof mod.extractLLMLimitations).toBe("function");
    expect(typeof mod.getModelForPhase).toBe("function");
  });

  it("fallback route passes through for non-generation subpaths", async () => {
    const mod = await import("../generation/index");
    const app = express();
    app.use(express.json());
    app.use("/api/projects", mod.default);

    const res = await request(app).get("/api/projects/proj1/unknown");
    expect(res.status).toBe(404);
    expect(res.body.error).toBeUndefined();
  });

  it("fallback route returns 404 for known generation subpath when project not found", async () => {
    mockStorage.getProject.mockResolvedValue(null);
    const mod = await import("../generation/index");
    const app = express();
    app.use(express.json());
    app.use("/api/projects", mod.default);

    const res = await request(app).get("/api/projects/proj1/chat");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Project not found");
  });

  it("fallback route returns 404 for known generation subpath when project exists", async () => {
    mockStorage.getProject.mockResolvedValue({ id: "proj1" });
    const mod = await import("../generation/index");
    const app = express();
    app.use(express.json());
    app.use("/api/projects", mod.default);

    const res = await request(app).get("/api/projects/proj1/chat");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Unknown generation endpoint");
  });
});
