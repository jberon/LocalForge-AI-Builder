import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../llm-client", () => ({
  LLM_DEFAULTS: {
    temperature: {
      planner: 0.2,
      builder: 0.4,
    },
  },
  generateCompletion: vi.fn().mockResolvedValue("mock completion"),
}));

vi.mock("../../../lib/constants", () => ({
  LLM: { DEFAULT_ENDPOINT: "http://localhost:1234/v1" },
}));

vi.mock("@shared/schema", () => ({
  getOptimalTemperature: vi.fn().mockReturnValue(0.3),
}));

vi.mock("../../../lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { BaseOrchestrator, LLMConfig } from "../base-orchestrator";
import { generateCompletion } from "../../../llm-client";
import { getOptimalTemperature } from "@shared/schema";
import type { LLMSettings } from "../types";

class TestOrchestrator extends BaseOrchestrator<{ type: string; data?: string }> {
  public callEmit(event: { type: string; data?: string }) {
    this.emit(event);
  }

  public callGetPlannerConfig() {
    return this.getPlannerConfig();
  }

  public callGetBuilderConfig() {
    return this.getBuilderConfig();
  }

  public async callCreateLLMCompletion(
    config: LLMConfig,
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number
  ) {
    return this.createLLMCompletion(config, systemPrompt, userPrompt, maxTokens);
  }

  public callLog(message: string, meta?: Record<string, unknown>) {
    this.log(message, meta);
  }

  public callLogWarn(message: string, meta?: Record<string, unknown>) {
    this.logWarn(message, meta);
  }

  public callLogError(message: string, meta?: Record<string, unknown>) {
    this.logError(message, meta);
  }

  public getAbortedState() {
    return this.aborted;
  }
}

function createSettings(overrides: Partial<LLMSettings> = {}): LLMSettings {
  return {
    endpoint: "http://test:1234/v1",
    model: "test-model",
    useDualModels: false,
    ...overrides,
  } as LLMSettings;
}

describe("BaseOrchestrator", () => {
  let onEvent: ReturnType<typeof vi.fn<(event: { type: string; data?: string }) => void>>;
  let orchestrator: TestOrchestrator;

  beforeEach(() => {
    vi.clearAllMocks();
    onEvent = vi.fn<(event: { type: string; data?: string }) => void>();
    orchestrator = new TestOrchestrator(createSettings(), onEvent);
  });

  describe("constructor", () => {
    it("sets initial aborted state to false", () => {
      expect(orchestrator.getAbortedState()).toBe(false);
    });
  });

  describe("abort", () => {
    it("sets aborted to true", () => {
      orchestrator.abort();
      expect(orchestrator.getAbortedState()).toBe(true);
    });
  });

  describe("emit", () => {
    it("calls onEvent with the provided event", () => {
      const event = { type: "test", data: "hello" };
      orchestrator.callEmit(event);
      expect(onEvent).toHaveBeenCalledWith(event);
    });
  });

  describe("getPlannerConfig", () => {
    it("returns single-model config when useDualModels is false", () => {
      const config = orchestrator.callGetPlannerConfig();
      expect(config).toEqual({
        endpoint: "http://test:1234/v1",
        model: "test-model",
        temperature: 0.2,
      });
    });

    it("uses DEFAULT_ENDPOINT when no endpoint is set", () => {
      orchestrator = new TestOrchestrator(
        createSettings({ endpoint: "" }),
        onEvent
      );
      const config = orchestrator.callGetPlannerConfig();
      expect(config.endpoint).toBe("http://localhost:1234/v1");
    });

    it("returns dual-model config with plannerModel", () => {
      orchestrator = new TestOrchestrator(
        createSettings({
          useDualModels: true,
          plannerModel: "planner-model",
          plannerTemperature: 0.15,
        }),
        onEvent
      );
      const config = orchestrator.callGetPlannerConfig();
      expect(config.model).toBe("planner-model");
      expect(config.temperature).toBe(0.15);
    });

    it("falls back to getOptimalTemperature when plannerTemperature is undefined", () => {
      orchestrator = new TestOrchestrator(
        createSettings({
          useDualModels: true,
          plannerModel: "planner-model",
        }),
        onEvent
      );
      const config = orchestrator.callGetPlannerConfig();
      expect(getOptimalTemperature).toHaveBeenCalledWith("planner-model", "planner");
      expect(config.temperature).toBe(0.3);
    });

    it("falls back to settings.model when plannerModel is not set", () => {
      orchestrator = new TestOrchestrator(
        createSettings({ useDualModels: true, model: "fallback-model" }),
        onEvent
      );
      const config = orchestrator.callGetPlannerConfig();
      expect(config.model).toBe("fallback-model");
    });
  });

  describe("getBuilderConfig", () => {
    it("returns single-model config when useDualModels is false", () => {
      const config = orchestrator.callGetBuilderConfig();
      expect(config).toEqual({
        endpoint: "http://test:1234/v1",
        model: "test-model",
        temperature: 0.4,
      });
    });

    it("returns dual-model config with builderModel", () => {
      orchestrator = new TestOrchestrator(
        createSettings({
          useDualModels: true,
          builderModel: "builder-model",
          builderTemperature: 0.5,
        }),
        onEvent
      );
      const config = orchestrator.callGetBuilderConfig();
      expect(config.model).toBe("builder-model");
      expect(config.temperature).toBe(0.5);
    });

    it("falls back to getOptimalTemperature when builderTemperature is undefined", () => {
      orchestrator = new TestOrchestrator(
        createSettings({
          useDualModels: true,
          builderModel: "builder-model",
        }),
        onEvent
      );
      const config = orchestrator.callGetBuilderConfig();
      expect(getOptimalTemperature).toHaveBeenCalledWith("builder-model", "builder");
      expect(config.temperature).toBe(0.3);
    });

    it("uses DEFAULT_ENDPOINT when endpoint is empty in dual model mode", () => {
      orchestrator = new TestOrchestrator(
        createSettings({ useDualModels: true, endpoint: "" }),
        onEvent
      );
      const config = orchestrator.callGetBuilderConfig();
      expect(config.endpoint).toBe("http://localhost:1234/v1");
    });
  });

  describe("createLLMCompletion", () => {
    it("delegates to generateCompletion", async () => {
      const config: LLMConfig = { endpoint: "http://test", model: "m", temperature: 0.5 };
      const result = await orchestrator.callCreateLLMCompletion(config, "sys", "usr", 1024);
      expect(generateCompletion).toHaveBeenCalledWith(config, "sys", "usr", 1024);
      expect(result).toBe("mock completion");
    });
  });

  describe("logging methods", () => {
    it("log calls logger.info with service name", async () => {
      const { logger } = await import("../../../lib/logger");
      orchestrator.callLog("test message", { key: "val" });
      expect(logger.info).toHaveBeenCalledWith("test message", {
        service: "TestOrchestrator",
        key: "val",
      });
    });

    it("logWarn calls logger.warn with service name", async () => {
      const { logger } = await import("../../../lib/logger");
      orchestrator.callLogWarn("warn message");
      expect(logger.warn).toHaveBeenCalledWith("warn message", {
        service: "TestOrchestrator",
      });
    });

    it("logError calls logger.error with service name", async () => {
      const { logger } = await import("../../../lib/logger");
      orchestrator.callLogError("error message");
      expect(logger.error).toHaveBeenCalledWith("error message", {
        service: "TestOrchestrator",
      });
    });
  });
});
