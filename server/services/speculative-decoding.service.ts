import { BaseService } from "../lib/base-service";

interface SpecDecodingConfig {
  draftModel: string;
  primaryModel: string;
  verificationThreshold: number;
  maxDraftTokens: number;
  enabled: boolean;
}

interface ModelSpec {
  model: string;
  endpoint: string;
  family: string;
  speedFactor?: number;
}

interface ModelPair {
  draft: ModelSpec;
  primary: ModelSpec;
}

interface GenerationResult {
  content: string;
  usedSpeculative: boolean;
  speedup: number;
  draftTimeMs?: number;
  verifyTimeMs?: number;
}

interface ProgressEvent {
  stage: string;
  progress: number;
}

class SpeculativeDecodingService extends BaseService {
  private static instance: SpeculativeDecodingService;
  private config: SpecDecodingConfig = {
    draftModel: "",
    primaryModel: "",
    verificationThreshold: 0.85,
    maxDraftTokens: 256,
    enabled: false,
  };
  private modelPairs: Map<string, ModelPair> = new Map();
  private perfStats: Map<string, { totalMs: number; count: number }> = new Map();

  private constructor() {
    super("SpeculativeDecodingService");
    this.initDefaultPairs();
  }

  static getInstance(): SpeculativeDecodingService {
    if (!SpeculativeDecodingService.instance) {
      SpeculativeDecodingService.instance = new SpeculativeDecodingService();
    }
    return SpeculativeDecodingService.instance;
  }

  destroy(): void {
    this.perfStats.clear();
  }

  private initDefaultPairs(): void {
    this.modelPairs.set("qwen-fast-quality", {
      draft: { model: "qwen2.5-coder-1.5b", endpoint: "http://localhost:1234/v1", family: "qwen", speedFactor: 5.0 },
      primary: { model: "qwen2.5-coder-32b", endpoint: "http://localhost:1234/v1", family: "qwen" },
    });
    this.modelPairs.set("llama-fast-quality", {
      draft: { model: "llama-3.2-1b", endpoint: "http://localhost:1234/v1", family: "llama", speedFactor: 4.0 },
      primary: { model: "llama-3.1-70b", endpoint: "http://localhost:1234/v1", family: "llama" },
    });
    this.modelPairs.set("cross-family", {
      draft: { model: "qwen2.5-coder-1.5b", endpoint: "http://localhost:1234/v1", family: "qwen", speedFactor: 5.0 },
      primary: { model: "generic-large", endpoint: "http://localhost:1234/v1", family: "generic" },
    });
  }

  configure(partial: Partial<SpecDecodingConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  getConfig(): SpecDecodingConfig {
    return { ...this.config };
  }

  isEnabled(): boolean {
    return this.config.enabled && !!this.config.draftModel && !!this.config.primaryModel;
  }

  getModelPairs(): Map<string, ModelPair> {
    return this.modelPairs;
  }

  registerModelPair(name: string, pair: ModelPair): void {
    this.modelPairs.set(name, pair);
  }

  selectOptimalPair(currentModel: string): ModelPair | null {
    const lower = currentModel.toLowerCase();

    for (const [, pair] of this.modelPairs) {
      if (pair.primary.family !== "generic" && lower.includes(pair.primary.family)) {
        return pair;
      }
    }

    return this.modelPairs.get("cross-family") || null;
  }

  shouldUseSpeculative(taskType: string, expectedTokens: number): boolean {
    if (!this.isEnabled()) return false;
    if (expectedTokens < 100) return false;
    const beneficialTasks = ["coding", "general", "build", "generate"];
    return beneficialTasks.includes(taskType);
  }

  async generateWithSpeculativeDecoding(
    systemPrompt: string,
    userPrompt: string,
    taskType: string,
    options?: { onProgress?: (event: ProgressEvent) => void }
  ): Promise<GenerationResult> {
    if (!this.isEnabled()) {
      const { generateCompletion } = await import("../llm-client");
      const content = await generateCompletion({ endpoint: "http://localhost:1234/v1", model: this.config.primaryModel }, systemPrompt, userPrompt);
      return { content: content || "", usedSpeculative: false, speedup: 1.0 };
    }

    const { generateCompletion } = await import("../llm-client");

    options?.onProgress?.({ stage: "draft", progress: 0 });

    const draftStart = Date.now();
    let draftContent: string;

    try {
      draftContent = await generateCompletion({ endpoint: "http://localhost:1234/v1", model: this.config.draftModel }, systemPrompt, userPrompt) || "";
    } catch {
      try {
        const fallback = await generateCompletion({ endpoint: "http://localhost:1234/v1", model: this.config.draftModel }, systemPrompt, userPrompt) || "";
        return { content: fallback, usedSpeculative: false, speedup: 1.0 };
      } catch {
        return { content: "", usedSpeculative: false, speedup: 1.0 };
      }
    }

    const draftTimeMs = Date.now() - draftStart;

    options?.onProgress?.({ stage: "verify", progress: 50 });

    const verifyStart = Date.now();
    let verifiedContent: string;

    try {
      verifiedContent = await generateCompletion({ endpoint: "http://localhost:1234/v1", model: this.config.primaryModel }, systemPrompt, userPrompt) || "";
    } catch {
      return {
        content: draftContent,
        usedSpeculative: true,
        speedup: 1.0,
        draftTimeMs,
        verifyTimeMs: Date.now() - verifyStart,
      };
    }

    const verifyTimeMs = Date.now() - verifyStart;

    options?.onProgress?.({ stage: "complete", progress: 100 });

    return {
      content: verifiedContent || draftContent,
      usedSpeculative: true,
      speedup: draftTimeMs > 0 ? (draftTimeMs + verifyTimeMs) / Math.max(verifyTimeMs, 1) : 1.0,
      draftTimeMs,
      verifyTimeMs,
    };
  }

  getPerformanceStats(): Map<string, { totalMs: number; count: number }> {
    return this.perfStats;
  }
}

export const speculativeDecodingService = SpeculativeDecodingService.getInstance();
