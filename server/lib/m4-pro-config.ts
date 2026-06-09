import os from "os";
import fs from "fs";
import path from "path";
import { TIMING, LIMITS } from "./constants";

interface DetectedHardware {
  totalMemoryGB: number;
  cpuCores: number;
  platform: string;
  arch: string;
  isAppleSilicon: boolean;
  freeMemoryGB: number;
  cpuModel: string;
}

interface AppleSiliconChipInfo {
  chip: string;
  gpuCores: number;
  neuralEngineCores: number;
  memoryBandwidthGBps: number;
  maxUnifiedMemoryGB: number;
}

const APPLE_SILICON_CHIPS: Record<string, AppleSiliconChipInfo> = {
  "m1": { chip: "M1", gpuCores: 8, neuralEngineCores: 16, memoryBandwidthGBps: 68, maxUnifiedMemoryGB: 16 },
  "m1-pro": { chip: "M1 Pro", gpuCores: 16, neuralEngineCores: 16, memoryBandwidthGBps: 200, maxUnifiedMemoryGB: 32 },
  "m1-max": { chip: "M1 Max", gpuCores: 32, neuralEngineCores: 16, memoryBandwidthGBps: 400, maxUnifiedMemoryGB: 64 },
  "m1-ultra": { chip: "M1 Ultra", gpuCores: 64, neuralEngineCores: 32, memoryBandwidthGBps: 800, maxUnifiedMemoryGB: 128 },
  "m2": { chip: "M2", gpuCores: 10, neuralEngineCores: 16, memoryBandwidthGBps: 100, maxUnifiedMemoryGB: 24 },
  "m2-pro": { chip: "M2 Pro", gpuCores: 19, neuralEngineCores: 16, memoryBandwidthGBps: 200, maxUnifiedMemoryGB: 32 },
  "m2-max": { chip: "M2 Max", gpuCores: 38, neuralEngineCores: 16, memoryBandwidthGBps: 400, maxUnifiedMemoryGB: 96 },
  "m2-ultra": { chip: "M2 Ultra", gpuCores: 76, neuralEngineCores: 32, memoryBandwidthGBps: 800, maxUnifiedMemoryGB: 192 },
  "m3": { chip: "M3", gpuCores: 10, neuralEngineCores: 16, memoryBandwidthGBps: 100, maxUnifiedMemoryGB: 24 },
  "m3-pro": { chip: "M3 Pro", gpuCores: 18, neuralEngineCores: 16, memoryBandwidthGBps: 150, maxUnifiedMemoryGB: 36 },
  "m3-max": { chip: "M3 Max", gpuCores: 40, neuralEngineCores: 16, memoryBandwidthGBps: 400, maxUnifiedMemoryGB: 128 },
  "m4": { chip: "M4", gpuCores: 10, neuralEngineCores: 16, memoryBandwidthGBps: 120, maxUnifiedMemoryGB: 32 },
  "m4-pro": { chip: "M4 Pro", gpuCores: 20, neuralEngineCores: 16, memoryBandwidthGBps: 273, maxUnifiedMemoryGB: 64 },
  "m4-max": { chip: "M4 Max", gpuCores: 40, neuralEngineCores: 16, memoryBandwidthGBps: 546, maxUnifiedMemoryGB: 128 },
  "m5": { chip: "M5", gpuCores: 12, neuralEngineCores: 16, memoryBandwidthGBps: 150, maxUnifiedMemoryGB: 32 },
  "m5-pro": { chip: "M5 Pro", gpuCores: 20, neuralEngineCores: 16, memoryBandwidthGBps: 300, maxUnifiedMemoryGB: 64 },
  "m5-max": { chip: "M5 Max", gpuCores: 48, neuralEngineCores: 16, memoryBandwidthGBps: 600, maxUnifiedMemoryGB: 192 },
  "m5-ultra": { chip: "M5 Ultra", gpuCores: 96, neuralEngineCores: 32, memoryBandwidthGBps: 1200, maxUnifiedMemoryGB: 384 },
};

export interface ModelRecommendation {
  id: string;
  name: string;
  role: "planner" | "builder" | "both";
  parameterSize: string;
  quantization: string;
  memoryGB: number;
  strengths: string[];
  lmStudioSearchTerm: string;
}

const MODEL_CATALOG: ModelRecommendation[] = [
  {
    id: "qwen2.5-coder-32b",
    name: "Qwen 2.5 Coder 32B Instruct",
    role: "builder",
    parameterSize: "32B",
    quantization: "Q4_K_M",
    memoryGB: 20,
    strengths: ["Top-tier code generation", "Multi-language support", "Large context window"],
    lmStudioSearchTerm: "qwen2.5-coder-32b",
  },
  {
    id: "qwen2.5-coder-14b",
    name: "Qwen 2.5 Coder 14B Instruct",
    role: "builder",
    parameterSize: "14B",
    quantization: "Q4_K_M",
    memoryGB: 10,
    strengths: ["Strong code generation", "Good speed/quality balance", "Efficient memory use"],
    lmStudioSearchTerm: "qwen2.5-coder-14b",
  },
  {
    id: "qwen2.5-coder-7b",
    name: "Qwen 2.5 Coder 7B Instruct",
    role: "both",
    parameterSize: "7B",
    quantization: "Q4_K_M",
    memoryGB: 5,
    strengths: ["Fast inference", "Low memory footprint", "Solid code quality for size"],
    lmStudioSearchTerm: "qwen2.5-coder-7b",
  },
  {
    id: "deepseek-coder-v2-lite",
    name: "DeepSeek Coder V2 Lite 16B",
    role: "builder",
    parameterSize: "16B",
    quantization: "Q4_K_M",
    memoryGB: 10,
    strengths: ["Mixture-of-experts architecture", "Excellent code completion", "Fill-in-middle support"],
    lmStudioSearchTerm: "deepseek-coder-v2",
  },
  {
    id: "llama-3.1-8b",
    name: "Llama 3.1 8B Instruct",
    role: "planner",
    parameterSize: "8B",
    quantization: "Q4_K_M",
    memoryGB: 5,
    strengths: ["Strong reasoning", "Instruction following", "Versatile general tasks"],
    lmStudioSearchTerm: "llama-3.1-8b",
  },
  {
    id: "llama-3.3-70b",
    name: "Llama 3.3 70B Instruct",
    role: "planner",
    parameterSize: "70B",
    quantization: "Q4_K_M",
    memoryGB: 42,
    strengths: ["Best-in-class reasoning", "Complex planning", "High accuracy"],
    lmStudioSearchTerm: "llama-3.3-70b",
  },
  {
    id: "codestral-22b",
    name: "Codestral 22B",
    role: "builder",
    parameterSize: "22B",
    quantization: "Q4_K_M",
    memoryGB: 14,
    strengths: ["Mistral's code model", "80+ languages", "Fast generation"],
    lmStudioSearchTerm: "codestral-22b",
  },
  {
    id: "phi-4-14b",
    name: "Phi 4 14B",
    role: "planner",
    parameterSize: "14B",
    quantization: "Q4_K_M",
    memoryGB: 9,
    strengths: ["Strong reasoning for size", "Math and logic", "Efficient architecture"],
    lmStudioSearchTerm: "phi-4",
  },
  {
    id: "gemma-2-27b",
    name: "Gemma 2 27B Instruct",
    role: "planner",
    parameterSize: "27B",
    quantization: "Q4_K_M",
    memoryGB: 17,
    strengths: ["Google's reasoning model", "Structured output", "Excellent instruction following"],
    lmStudioSearchTerm: "gemma-2-27b",
  },
  {
    id: "starcoder2-15b",
    name: "StarCoder2 15B",
    role: "builder",
    parameterSize: "15B",
    quantization: "Q4_K_M",
    memoryGB: 10,
    strengths: ["Code-specific training", "619 languages", "Fill-in-middle support"],
    lmStudioSearchTerm: "starcoder2-15b",
  },
  {
    id: "qwen3-coder-30b",
    name: "Qwen3 Coder 30B",
    role: "builder",
    parameterSize: "30B",
    quantization: "Q4_K_M",
    memoryGB: 19,
    strengths: ["Latest Qwen code model", "Thinking mode for complex tasks", "Superior React generation", "128K context"],
    lmStudioSearchTerm: "qwen3-coder-30b",
  },
  {
    id: "devstral-small-24b",
    name: "Devstral Small 24B",
    role: "builder",
    parameterSize: "24B",
    quantization: "Q4_K_M",
    memoryGB: 15,
    strengths: ["Agentic coding specialist", "SWE-bench top performer", "128K context window"],
    lmStudioSearchTerm: "devstral-small",
  },
  {
    id: "qwq-32b",
    name: "QwQ 32B",
    role: "planner",
    parameterSize: "32B",
    quantization: "Q4_K_M",
    memoryGB: 20,
    strengths: ["Deep reasoning model", "Chain-of-thought planning", "Excellent at architecture decisions"],
    lmStudioSearchTerm: "qwq-32b",
  },
  {
    id: "deepseek-r1-32b",
    name: "DeepSeek R1 Distill 32B",
    role: "planner",
    parameterSize: "32B",
    quantization: "Q4_K_M",
    memoryGB: 20,
    strengths: ["Reasoning distillation from R1", "Strong logical planning", "Code-aware architecture"],
    lmStudioSearchTerm: "deepseek-r1-distill-qwen-32b",
  },
];

export { MODEL_CATALOG, APPLE_SILICON_CHIPS };
export type { AppleSiliconChipInfo };

function detectAppleSiliconChip(cpuModel: string, memoryGB: number): AppleSiliconChipInfo | null {
  const model = cpuModel.toLowerCase();
  const generations = ["m5", "m4", "m3", "m2", "m1"];

  for (const gen of generations) {
    if (!model.includes(gen)) continue;
    if (model.includes(`${gen} ultra`) || model.includes(`${gen}-ultra`)) return APPLE_SILICON_CHIPS[`${gen}-ultra`] || null;
    if (model.includes(`${gen} max`) || model.includes(`${gen}-max`)) return APPLE_SILICON_CHIPS[`${gen}-max`] || null;
    if (model.includes(`${gen} pro`) || model.includes(`${gen}-pro`)) return APPLE_SILICON_CHIPS[`${gen}-pro`] || null;
    return APPLE_SILICON_CHIPS[gen] || null;
  }

  if (memoryGB > 128) return APPLE_SILICON_CHIPS["m5-ultra"];
  if (memoryGB > 96) return APPLE_SILICON_CHIPS["m5-max"];
  if (memoryGB > 48) return APPLE_SILICON_CHIPS["m5-pro"];
  if (memoryGB > 24) return APPLE_SILICON_CHIPS["m5"];
  return APPLE_SILICON_CHIPS["m4"];
}

function detectHardware(): DetectedHardware {
  const totalMemoryGB = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const freeMemoryGB = Math.round(os.freemem() / (1024 * 1024 * 1024));
  const cpuCores = os.cpus().length;
  const platform = os.platform();
  const arch = os.arch();
  const cpuModel = os.cpus()[0]?.model || "Unknown";
  const isAppleSilicon = platform === "darwin" && arch === "arm64";

  return { totalMemoryGB, cpuCores, platform, arch, isAppleSilicon, freeMemoryGB, cpuModel };
}

export const detectedHardware = detectHardware();

const chipInfo = detectedHardware.isAppleSilicon
  ? detectAppleSiliconChip(detectedHardware.cpuModel, detectedHardware.totalMemoryGB)
  : null;

export const detectedChip = chipInfo;

export type HardwareTier = "low" | "mid" | "high" | "ultra";

export function getHardwareTier(): HardwareTier {
  const mem = detectedHardware.totalMemoryGB;
  const cores = detectedHardware.cpuCores;
  if (mem >= 128 || cores >= 32) return "ultra";
  if (mem >= 48 && cores >= 12) return "high";
  if (mem >= 24 && cores >= 8) return "mid";
  return "low";
}

const tier = getHardwareTier();
const isHighEnd = tier === "high" || tier === "ultra";

export const M4_PRO_OPTIMIZED = {
  memory: {
    maxModelSizeMB: isHighEnd ? 45056 : 24576,
    contextReservedMB: isHighEnd ? 16384 : 8192,
    systemReservedMB: 4096,
    totalAvailableMB: detectedHardware.totalMemoryGB * 1024,
    llmPoolSizeMB: Math.round(detectedHardware.totalMemoryGB * 0.75) * 1024,
    appReservedMB: 4096,
  },
  lmStudio: {
    gpuLayers: -1,
    contextLength: isHighEnd ? 65536 : 32768,
    batchSize: isHighEnd ? 2048 : 1024,
    threads: Math.max(4, Math.floor(detectedHardware.cpuCores * 0.75)),
    flashAttention: true,
    memoryMap: true,
    keepInMemory: true,
    gpuOffloadPercent: detectedHardware.isAppleSilicon ? 100 : 80,
  },
  hardware: {
    cpuCores: detectedHardware.cpuCores,
    performanceCores: Math.ceil(detectedHardware.cpuCores * 0.7),
    efficiencyCores: Math.floor(detectedHardware.cpuCores * 0.3),
    gpuCores: chipInfo?.gpuCores ?? (detectedHardware.isAppleSilicon ? 10 : 0),
    neuralEngineCores: chipInfo?.neuralEngineCores ?? (detectedHardware.isAppleSilicon ? 16 : 0),
    unifiedMemoryGB: detectedHardware.totalMemoryGB,
    memoryBandwidthGBps: chipInfo?.memoryBandwidthGBps ?? (detectedHardware.isAppleSilicon ? 100 : 50),
    ssdSpeedGBps: 4.0,
    chipName: chipInfo?.chip ?? (detectedHardware.isAppleSilicon ? "Apple Silicon" : `${os.platform()} ${detectedHardware.arch}`),
    architecture: detectedHardware.isAppleSilicon
      ? `Apple Silicon (${detectedHardware.arch})`
      : `${os.platform()} ${detectedHardware.arch}`,
    tier,
  },
  recommended: {
    plannerModel: isHighEnd ? "Llama 3.3 70B Instruct" : "Phi 4 14B",
    builderModel: isHighEnd ? "Qwen 2.5 Coder 32B Instruct" : "Qwen 2.5 Coder 14B Instruct",
    plannerMemoryGB: isHighEnd ? 42 : 9,
    builderMemoryGB: isHighEnd ? 20 : 10,
    plannerTemperature: 0.25,
    builderTemperature: 0.3,
    plannerContextLength: isHighEnd ? 65536 : 32768,
    builderContextLength: isHighEnd ? 65536 : 32768,
  },
  connection: {
    maxQueueSize: isHighEnd ? 30 : 20,
    requestTimeoutMs: TIMING.LLM_REQUEST_TIMEOUT_MS,
    streamChunkSize: isHighEnd ? 2048 : 1024,
    throttleMs: isHighEnd ? 25 : 50,
    maxRetries: LIMITS.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
    retryDelayMs: TIMING.RETRY_BASE_DELAY_MS,
    maxConcurrentRequests: isHighEnd ? 2 : 1,
    connectionPoolSize: isHighEnd ? 5 : 3,
    keepAliveMs: TIMING.CLEANUP_INTERVAL_MS,
  },
  circuitBreaker: {
    failureThreshold: LIMITS.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
    successThreshold: LIMITS.CIRCUIT_BREAKER_SUCCESS_THRESHOLD,
    timeout: TIMING.MEDIUM_TIMEOUT_MS,
    halfOpenMaxRequests: 1,
  },
  performance: {
    enableParallelGeneration: true,
    maxParallelTasks: isHighEnd ? Math.max(2, Math.floor(detectedHardware.cpuCores / 3)) : Math.max(1, Math.floor(detectedHardware.cpuCores / 4)),
    enableStreamingOptimization: true,
    enableMemoryPressureMonitoring: true,
    memoryPressureThresholdPercent: isHighEnd ? 85 : 80,
    enableGCHints: true,
    gcIntervalMs: TIMING.EVICTION_INTERVAL_MS,
    enableCaching: true,
    cacheMaxSizeMB: Math.min(isHighEnd ? 1024 : 512, Math.round(detectedHardware.totalMemoryGB * 15)),
    cacheTTLMs: TIMING.CACHE_TTL_MS,
  },
  concurrency: {
    maxConcurrentBuilds: isHighEnd ? 2 : 1,
    maxConcurrentValidations: isHighEnd ? Math.max(2, Math.floor(detectedHardware.cpuCores / 3)) : Math.max(1, Math.floor(detectedHardware.cpuCores / 4)),
    maxConcurrentDeployments: 1,
    taskQueueStrategy: "priority" as const,
    workerPoolSize: isHighEnd ? Math.max(4, Math.floor(detectedHardware.cpuCores * 0.6)) : Math.max(2, Math.floor(detectedHardware.cpuCores / 2)),
  },
  qualityBoost: {
    enabled: isHighEnd,
    maxReviewFixAttempts: isHighEnd ? 2 : 1,
    bestOfN_count: isHighEnd ? 5 : 3,
    maxParallelGenerations: isHighEnd ? 5 : 3,
    maxConcurrentChunks: isHighEnd ? 5 : 3,
    lookaheadDepth: isHighEnd ? 3 : 2,
    enableAggressiveMultiPass: isHighEnd,
  },
} as const;

export function getRecommendedModels(availableMemoryGB?: number): { planner: ModelRecommendation; builder: ModelRecommendation; alternatives: ModelRecommendation[] } {
  const memGB = availableMemoryGB ?? detectedHardware.totalMemoryGB;
  const usableMemGB = Math.floor(memGB * 0.85);

  const plannerCandidates = MODEL_CATALOG
    .filter(m => (m.role === "planner" || m.role === "both") && m.memoryGB <= usableMemGB)
    .sort((a, b) => b.memoryGB - a.memoryGB);

  const builderCandidates = MODEL_CATALOG
    .filter(m => (m.role === "builder" || m.role === "both") && m.memoryGB <= usableMemGB)
    .sort((a, b) => b.memoryGB - a.memoryGB);

  const planner = plannerCandidates[0] || MODEL_CATALOG.find(m => m.id === "qwen2.5-coder-7b")!;
  const builder = builderCandidates[0] || MODEL_CATALOG.find(m => m.id === "qwen2.5-coder-7b")!;

  const alternatives = MODEL_CATALOG
    .filter(m => m.memoryGB <= usableMemGB && m.id !== planner.id && m.id !== builder.id)
    .slice(0, 4);

  return { planner, builder, alternatives };
}

export function matchLoadedModels(loadedModelIds: string[]): {
  plannerMatch: { model: ModelRecommendation; loadedId: string } | null;
  builderMatch: { model: ModelRecommendation; loadedId: string } | null;
  allMatches: Array<{ model: ModelRecommendation; loadedId: string; score: number }>;
} {
  const allMatches: Array<{ model: ModelRecommendation; loadedId: string; score: number }> = [];

  for (const loadedId of loadedModelIds) {
    const normalizedId = loadedId.toLowerCase().replace(/[_\-\.]/g, "");
    for (const catalogModel of MODEL_CATALOG) {
      const searchTerms = catalogModel.lmStudioSearchTerm.toLowerCase().replace(/[_\-\.]/g, "").split(" ");
      const nameTerms = catalogModel.name.toLowerCase().replace(/[_\-\.]/g, "").split(" ");

      let score = 0;
      for (const term of searchTerms) {
        if (normalizedId.includes(term)) score += 10;
      }
      for (const term of nameTerms) {
        if (normalizedId.includes(term)) score += 3;
      }

      if (score > 0) {
        allMatches.push({ model: catalogModel, loadedId, score });
      }
    }
  }

  allMatches.sort((a, b) => b.score - a.score);

  const plannerMatch = allMatches.find(m => m.model.role === "planner" || m.model.role === "both") || null;
  const builderMatch = allMatches.find(m => m.model.role === "builder" || m.model.role === "both") || null;

  return {
    plannerMatch: plannerMatch ? { model: plannerMatch.model, loadedId: plannerMatch.loadedId } : null,
    builderMatch: builderMatch ? { model: builderMatch.model, loadedId: builderMatch.loadedId } : null,
    allMatches,
  };
}

type DeepWiden<T> = T extends (infer U)[]
  ? DeepWiden<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepWiden<T[K]> }
    : T extends number
      ? number
      : T extends string
        ? string
        : T extends boolean
          ? boolean
          : T;

function applyActiveProfile<T extends typeof M4_PRO_OPTIMIZED>(cfg: T): T {
  return applyPerformanceProfile(cfg as typeof M4_PRO_OPTIMIZED, activePerformanceProfile) as T;
}

export function getOptimalConfig(availableMemoryGB?: number, options?: { skipActiveProfile?: boolean }) {
  const memGB = availableMemoryGB ?? detectedHardware.totalMemoryGB;
  const { planner, builder } = getRecommendedModels(memGB);

  const baseRecommended = {
    plannerModel: planner.name,
    builderModel: builder.name,
    plannerMemoryGB: planner.memoryGB,
    builderMemoryGB: builder.memoryGB,
    plannerTemperature: 0.25,
    builderTemperature: 0.3,
    plannerContextLength: 32768,
    builderContextLength: 32768,
  };

  let result: DeepWiden<typeof M4_PRO_OPTIMIZED>;
  if (memGB >= 64) {
    result = {
      ...M4_PRO_OPTIMIZED,
      memory: {
        ...M4_PRO_OPTIMIZED.memory,
        totalAvailableMB: memGB * 1024,
        llmPoolSizeMB: Math.round(memGB * 0.75) * 1024,
        maxModelSizeMB: 45056,
        contextReservedMB: 16384,
      },
      lmStudio: {
        ...M4_PRO_OPTIMIZED.lmStudio,
        contextLength: 65536,
        batchSize: 2048,
      },
      recommended: {
        ...baseRecommended,
        plannerContextLength: 65536,
        builderContextLength: 65536,
      },
    };
  } else if (memGB >= 48) {
    result = {
      ...M4_PRO_OPTIMIZED,
      memory: {
        ...M4_PRO_OPTIMIZED.memory,
        totalAvailableMB: memGB * 1024,
        llmPoolSizeMB: Math.round(memGB * 0.75) * 1024,
        maxModelSizeMB: 32768,
        contextReservedMB: 12288,
      },
      lmStudio: {
        ...M4_PRO_OPTIMIZED.lmStudio,
        contextLength: 65536,
        batchSize: 2048,
      },
      recommended: {
        ...baseRecommended,
        plannerContextLength: 65536,
        builderContextLength: 65536,
      },
    };
  } else if (memGB >= 36) {
    result = {
      ...M4_PRO_OPTIMIZED,
      recommended: baseRecommended,
    };
  } else if (memGB >= 24) {
    result = {
      ...M4_PRO_OPTIMIZED,
      recommended: {
        ...baseRecommended,
        plannerContextLength: 16384,
        builderContextLength: 16384,
      },
      lmStudio: {
        ...M4_PRO_OPTIMIZED.lmStudio,
        contextLength: 16384,
        batchSize: 512,
      },
    };
  } else if (memGB >= 16) {
    result = {
      ...M4_PRO_OPTIMIZED,
      recommended: {
        ...baseRecommended,
        plannerTemperature: 0.3,
        builderTemperature: 0.35,
        plannerContextLength: 16384,
        builderContextLength: 16384,
      },
      lmStudio: {
        ...M4_PRO_OPTIMIZED.lmStudio,
        contextLength: 16384,
        batchSize: 512,
      },
    };
  } else {
    result = {
      ...M4_PRO_OPTIMIZED,
      recommended: {
        ...baseRecommended,
        plannerTemperature: 0.3,
        builderTemperature: 0.4,
        plannerContextLength: 8192,
        builderContextLength: 8192,
      },
      lmStudio: {
        ...M4_PRO_OPTIMIZED.lmStudio,
        contextLength: 8192,
        batchSize: 256,
      },
    };
  }

  return options?.skipActiveProfile
    ? (result as typeof M4_PRO_OPTIMIZED)
    : applyActiveProfile(result as typeof M4_PRO_OPTIMIZED);
}

export type PerformanceProfile = "efficiency" | "balanced" | "performance";

export interface PerformanceProfileConfig {
  label: string;
  description: string;
  temperatureMultiplier: number;
  contextLengthMultiplier: number;
  batchSizeMultiplier: number;
  maxConcurrentRequests: number;
  qualityBoostEnabled: boolean;
  maxParallelTasks: number;
  cacheMaxSizeFactor: number;
}

export interface PerformanceProfileTuning {
  gpuOffloadPercent: number;
  threadFactor: number;
  memoryPoolFactor: number;
  gpuLayersFactor: number;
  contextReservedFactor: number;
}

const PERFORMANCE_PROFILES: Record<PerformanceProfile, PerformanceProfileConfig & PerformanceProfileTuning> = {
  efficiency: {
    label: "Efficiency",
    description: "Lower resource usage, faster responses. Best for constrained hardware or simple tasks.",
    temperatureMultiplier: 1.1,
    contextLengthMultiplier: 0.5,
    batchSizeMultiplier: 0.5,
    maxConcurrentRequests: 1,
    qualityBoostEnabled: false,
    maxParallelTasks: 1,
    cacheMaxSizeFactor: 0.5,
    gpuOffloadPercent: 75,
    threadFactor: 0.6,
    memoryPoolFactor: 0.6,
    gpuLayersFactor: 0.5,
    contextReservedFactor: 0.5,
  },
  balanced: {
    label: "Balanced",
    description: "Default profile. Balances speed and quality for typical development workflows.",
    temperatureMultiplier: 1.0,
    contextLengthMultiplier: 1.0,
    batchSizeMultiplier: 1.0,
    maxConcurrentRequests: 1,
    qualityBoostEnabled: false,
    maxParallelTasks: 1,
    cacheMaxSizeFactor: 1.0,
    gpuOffloadPercent: 100,
    threadFactor: 1.0,
    memoryPoolFactor: 1.0,
    gpuLayersFactor: 1.0,
    contextReservedFactor: 1.0,
  },
  performance: {
    label: "Performance",
    description: "Maximum quality and parallelism. Uses more memory and CPU for best results.",
    temperatureMultiplier: 0.9,
    contextLengthMultiplier: 2.0,
    batchSizeMultiplier: 1.5,
    maxConcurrentRequests: 2,
    qualityBoostEnabled: true,
    maxParallelTasks: 2,
    cacheMaxSizeFactor: 1.5,
    gpuOffloadPercent: 100,
    threadFactor: 1.1,
    memoryPoolFactor: 1.15,
    gpuLayersFactor: 1.0,
    contextReservedFactor: 1.5,
  },
};

export { PERFORMANCE_PROFILES };

export function applyPerformanceProfile(
  baseConfig: typeof M4_PRO_OPTIMIZED,
  profile: PerformanceProfile
): typeof M4_PRO_OPTIMIZED {
  const p = PERFORMANCE_PROFILES[profile];
  const baseThreads = baseConfig.lmStudio.threads;
  const tunedThreads = Math.max(1, Math.min(detectedHardware.cpuCores, Math.round(baseThreads * p.threadFactor)));
  const tunedPool = Math.max(
    1024,
    Math.min(
      detectedHardware.totalMemoryGB * 1024,
      Math.round(baseConfig.memory.llmPoolSizeMB * p.memoryPoolFactor),
    ),
  );
  const tunedMaxModel = Math.max(
    1024,
    Math.min(
      detectedHardware.totalMemoryGB * 1024,
      Math.round(baseConfig.memory.maxModelSizeMB * p.memoryPoolFactor),
    ),
  );
  const baseGpuLayers = baseConfig.lmStudio.gpuLayers;
  const tunedGpuLayers =
    baseGpuLayers < 0
      ? baseGpuLayers
      : Math.max(0, Math.round(baseGpuLayers * p.gpuLayersFactor));
  const tunedContextReserved = Math.max(
    512,
    Math.min(
      detectedHardware.totalMemoryGB * 1024,
      Math.round(baseConfig.memory.contextReservedMB * p.contextReservedFactor),
    ),
  );

  return {
    ...baseConfig,
    lmStudio: {
      ...baseConfig.lmStudio,
      contextLength: Math.max(
        2048,
        Math.min(262144, Math.round(baseConfig.lmStudio.contextLength * p.contextLengthMultiplier)),
      ),
      batchSize: Math.max(
        64,
        Math.min(8192, Math.round(baseConfig.lmStudio.batchSize * p.batchSizeMultiplier)),
      ),
      threads: tunedThreads,
      gpuOffloadPercent: p.gpuOffloadPercent,
      gpuLayers: tunedGpuLayers,
    },
    memory: {
      ...baseConfig.memory,
      llmPoolSizeMB: tunedPool,
      maxModelSizeMB: tunedMaxModel,
      contextReservedMB: tunedContextReserved,
    },
    connection: {
      ...baseConfig.connection,
      maxConcurrentRequests: p.maxConcurrentRequests,
    },
    performance: {
      ...baseConfig.performance,
      maxParallelTasks: p.maxParallelTasks,
      cacheMaxSizeMB: Math.round(baseConfig.performance.cacheMaxSizeMB * p.cacheMaxSizeFactor),
    },
    qualityBoost: {
      ...baseConfig.qualityBoost,
      enabled: p.qualityBoostEnabled,
    },
  } as typeof M4_PRO_OPTIMIZED;
}

export function getPerformanceProfileConfig(profile: PerformanceProfile): PerformanceProfileConfig {
  return PERFORMANCE_PROFILES[profile];
}

const PERF_PROFILE_FILE = path.join(process.cwd(), ".data", "perf-profile.json");

function loadActiveProfileFromDisk(): PerformanceProfile {
  try {
    if (fs.existsSync(PERF_PROFILE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PERF_PROFILE_FILE, "utf8"));
      if (raw?.profile === "efficiency" || raw?.profile === "balanced" || raw?.profile === "performance") {
        return raw.profile;
      }
    }
  } catch {
    // ignore — fall back to default
  }
  return "balanced";
}

let activePerformanceProfile: PerformanceProfile = loadActiveProfileFromDisk();

export function getActivePerformanceProfile(): PerformanceProfile {
  return activePerformanceProfile;
}

export function setActivePerformanceProfile(profile: PerformanceProfile): void {
  activePerformanceProfile = profile;
  try {
    fs.mkdirSync(path.dirname(PERF_PROFILE_FILE), { recursive: true });
    fs.writeFileSync(PERF_PROFILE_FILE, JSON.stringify({ profile, updatedAt: Date.now() }, null, 2));
  } catch {
    // ignore disk persistence errors — in-memory value still applies
  }
}

export function getRecommendedPerformanceProfile(): PerformanceProfile {
  const t = getHardwareTier();
  if (t === "low") return "efficiency";
  if (t === "mid") return "balanced";
  return "performance";
}

export type M4ProConfig = typeof M4_PRO_OPTIMIZED;

export interface MemoryPressureStatus {
  level: "normal" | "warning" | "critical";
  usedPercent: number;
  freeMemoryGB: number;
  totalMemoryGB: number;
  recommendation: string | null;
}

export function getMemoryPressure(): MemoryPressureStatus {
  const totalGB = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const freeGB = Math.round((os.freemem() / (1024 * 1024 * 1024)) * 10) / 10;
  const usedPercent = Math.round(((totalGB - freeGB) / totalGB) * 100);

  if (usedPercent >= 90) {
    return {
      level: "critical",
      usedPercent,
      freeMemoryGB: freeGB,
      totalMemoryGB: totalGB,
      recommendation: "Memory critically low. Consider closing other applications or using a smaller model.",
    };
  }
  if (usedPercent >= 75) {
    return {
      level: "warning",
      usedPercent,
      freeMemoryGB: freeGB,
      totalMemoryGB: totalGB,
      recommendation: "Memory usage is high. A smaller model may improve performance.",
    };
  }
  return {
    level: "normal",
    usedPercent,
    freeMemoryGB: freeGB,
    totalMemoryGB: totalGB,
    recommendation: null,
  };
}

export function getAppleSiliconOptimalThreads(chipInfo: AppleSiliconChipInfo | null, cpuCores: number): number {
  if (!chipInfo) return Math.max(4, Math.floor(cpuCores * 0.75));

  const pCores = Math.ceil(cpuCores * 0.7);
  return Math.max(4, pCores - 1);
}

export function getAppleSiliconOptimalBatchSize(chipInfo: AppleSiliconChipInfo | null, memoryGB: number): number {
  if (!chipInfo) return 512;

  const bandwidth = chipInfo.memoryBandwidthGBps;
  if (bandwidth >= 400) return 2048;
  if (bandwidth >= 200) return 1024;
  if (bandwidth >= 100) return 512;
  return 256;
}

export function getAppleSiliconOptimalContextLength(chipInfo: AppleSiliconChipInfo | null, memoryGB: number): number {
  if (!chipInfo) {
    if (memoryGB >= 48) return 65536;
    if (memoryGB >= 24) return 32768;
    if (memoryGB >= 16) return 16384;
    return 8192;
  }

  if (memoryGB >= 96) return 131072;
  if (memoryGB >= 64) return 65536;
  if (memoryGB >= 36) return 32768;
  if (memoryGB >= 24) return 16384;
  return 8192;
}
