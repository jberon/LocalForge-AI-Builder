import { describe, it, expect } from "vitest";
import {
  detectedHardware,
  M4_PRO_OPTIMIZED,
  getOptimalConfig,
  getRecommendedModels,
  matchLoadedModels,
  MODEL_CATALOG,
  APPLE_SILICON_CHIPS,
  detectedChip,
  getAppleSiliconOptimalThreads,
  getAppleSiliconOptimalBatchSize,
  getAppleSiliconOptimalContextLength,
  getMemoryPressure,
  type M4ProConfig,
} from "./m4-pro-config";

describe("detectedHardware", () => {
  it("has required properties", () => {
    expect(detectedHardware).toHaveProperty("totalMemoryGB");
    expect(detectedHardware).toHaveProperty("cpuCores");
    expect(detectedHardware).toHaveProperty("platform");
    expect(detectedHardware).toHaveProperty("arch");
    expect(detectedHardware).toHaveProperty("isAppleSilicon");
    expect(detectedHardware).toHaveProperty("freeMemoryGB");
    expect(detectedHardware).toHaveProperty("cpuModel");
  });

  it("returns numeric values for memory and cores", () => {
    expect(typeof detectedHardware.totalMemoryGB).toBe("number");
    expect(typeof detectedHardware.cpuCores).toBe("number");
    expect(detectedHardware.cpuCores).toBeGreaterThan(0);
  });

  it("returns string values for platform and arch", () => {
    expect(typeof detectedHardware.platform).toBe("string");
    expect(typeof detectedHardware.arch).toBe("string");
  });

  it("isAppleSilicon is boolean", () => {
    expect(typeof detectedHardware.isAppleSilicon).toBe("boolean");
  });
});

describe("APPLE_SILICON_CHIPS", () => {
  it("has profiles for M1 through M4 variants", () => {
    expect(APPLE_SILICON_CHIPS["m1"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m1-pro"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m2"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m3"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m4"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m4-pro"]).toBeDefined();
    expect(APPLE_SILICON_CHIPS["m4-max"]).toBeDefined();
  });

  it("has correct GPU core counts per chip", () => {
    expect(APPLE_SILICON_CHIPS["m1"].gpuCores).toBe(8);
    expect(APPLE_SILICON_CHIPS["m1-pro"].gpuCores).toBe(16);
    expect(APPLE_SILICON_CHIPS["m2-max"].gpuCores).toBe(38);
    expect(APPLE_SILICON_CHIPS["m4-pro"].gpuCores).toBe(20);
    expect(APPLE_SILICON_CHIPS["m4-max"].gpuCores).toBe(40);
  });

  it("each chip has required properties", () => {
    for (const [, chip] of Object.entries(APPLE_SILICON_CHIPS)) {
      expect(chip.chip).toBeDefined();
      expect(chip.gpuCores).toBeGreaterThan(0);
      expect(chip.neuralEngineCores).toBeGreaterThan(0);
      expect(chip.memoryBandwidthGBps).toBeGreaterThan(0);
      expect(chip.maxUnifiedMemoryGB).toBeGreaterThan(0);
    }
  });
});

describe("MODEL_CATALOG", () => {
  it("has multiple model entries", () => {
    expect(MODEL_CATALOG.length).toBeGreaterThan(5);
  });

  it("each model has required fields", () => {
    for (const model of MODEL_CATALOG) {
      expect(model.id).toBeDefined();
      expect(model.name).toBeDefined();
      expect(["planner", "builder", "both"]).toContain(model.role);
      expect(model.memoryGB).toBeGreaterThan(0);
      expect(model.strengths.length).toBeGreaterThan(0);
      expect(model.lmStudioSearchTerm).toBeDefined();
    }
  });

  it("includes popular LM Studio models", () => {
    const ids = MODEL_CATALOG.map(m => m.id);
    expect(ids).toContain("qwen2.5-coder-32b");
    expect(ids).toContain("qwen2.5-coder-14b");
    expect(ids).toContain("qwen2.5-coder-7b");
    expect(ids).toContain("llama-3.1-8b");
  });
});

describe("M4_PRO_OPTIMIZED", () => {
  it("has memory config", () => {
    expect(M4_PRO_OPTIMIZED.memory).toBeDefined();
    expect(M4_PRO_OPTIMIZED.memory.maxModelSizeMB).toBe(24576);
    expect(M4_PRO_OPTIMIZED.memory.contextReservedMB).toBe(8192);
    expect(M4_PRO_OPTIMIZED.memory.systemReservedMB).toBe(4096);
  });

  it("has lmStudio config", () => {
    expect(M4_PRO_OPTIMIZED.lmStudio).toBeDefined();
    expect(M4_PRO_OPTIMIZED.lmStudio.gpuLayers).toBe(-1);
    expect(M4_PRO_OPTIMIZED.lmStudio.contextLength).toBe(32768);
    expect(M4_PRO_OPTIMIZED.lmStudio.flashAttention).toBe(true);
  });

  it("has hardware config with chipName", () => {
    expect(M4_PRO_OPTIMIZED.hardware).toBeDefined();
    expect(M4_PRO_OPTIMIZED.hardware.cpuCores).toBe(detectedHardware.cpuCores);
    expect(M4_PRO_OPTIMIZED.hardware.chipName).toBeDefined();
  });

  it("has recommended models", () => {
    expect(M4_PRO_OPTIMIZED.recommended.plannerModel).toBeDefined();
    expect(M4_PRO_OPTIMIZED.recommended.builderModel).toBeDefined();
  });

  it("has connection config", () => {
    expect(M4_PRO_OPTIMIZED.connection.maxQueueSize).toBe(20);
    expect(M4_PRO_OPTIMIZED.connection.maxConcurrentRequests).toBe(1);
  });

  it("has circuitBreaker config", () => {
    expect(M4_PRO_OPTIMIZED.circuitBreaker.failureThreshold).toBeDefined();
    expect(M4_PRO_OPTIMIZED.circuitBreaker.successThreshold).toBeDefined();
  });

  it("has performance config", () => {
    expect(M4_PRO_OPTIMIZED.performance.enableParallelGeneration).toBe(true);
    expect(M4_PRO_OPTIMIZED.performance.enableCaching).toBe(true);
  });

  it("has concurrency config", () => {
    expect(M4_PRO_OPTIMIZED.concurrency.maxConcurrentBuilds).toBe(1);
    expect(M4_PRO_OPTIMIZED.concurrency.taskQueueStrategy).toBe("priority");
  });
});

describe("getRecommendedModels", () => {
  it("returns planner and builder recommendations", () => {
    const result = getRecommendedModels(32);
    expect(result.planner).toBeDefined();
    expect(result.builder).toBeDefined();
    expect(result.planner.role === "planner" || result.planner.role === "both").toBe(true);
    expect(result.builder.role === "builder" || result.builder.role === "both").toBe(true);
  });

  it("returns smaller models for low memory", () => {
    const lowMem = getRecommendedModels(8);
    const highMem = getRecommendedModels(64);
    expect(lowMem.builder.memoryGB).toBeLessThanOrEqual(highMem.builder.memoryGB);
  });

  it("returns alternatives", () => {
    const result = getRecommendedModels(32);
    expect(Array.isArray(result.alternatives)).toBe(true);
  });

  it("models fit within available memory", () => {
    const result = getRecommendedModels(16);
    const usable = Math.floor(16 * 0.85);
    expect(result.planner.memoryGB).toBeLessThanOrEqual(usable);
    expect(result.builder.memoryGB).toBeLessThanOrEqual(usable);
  });
});

describe("matchLoadedModels", () => {
  it("matches qwen2.5-coder model IDs", () => {
    const result = matchLoadedModels(["qwen2.5-coder-32b-instruct"]);
    expect(result.builderMatch).not.toBeNull();
    expect(result.builderMatch!.model.id).toBe("qwen2.5-coder-32b");
  });

  it("matches llama model IDs", () => {
    const result = matchLoadedModels(["meta-llama-3.1-8b-instruct"]);
    expect(result.plannerMatch).not.toBeNull();
  });

  it("returns null for unrecognized models", () => {
    const result = matchLoadedModels(["totally-unknown-model-xyz"]);
    expect(result.plannerMatch).toBeNull();
    expect(result.builderMatch).toBeNull();
    expect(result.allMatches).toHaveLength(0);
  });

  it("handles empty input", () => {
    const result = matchLoadedModels([]);
    expect(result.plannerMatch).toBeNull();
    expect(result.builderMatch).toBeNull();
    expect(result.allMatches).toHaveLength(0);
  });

  it("handles multiple loaded models", () => {
    const result = matchLoadedModels([
      "qwen2.5-coder-14b-instruct",
      "meta-llama-3.1-8b-instruct",
    ]);
    expect(result.allMatches.length).toBeGreaterThan(0);
  });
});

describe("getOptimalConfig", () => {
  it("returns high-end config for 48+ GB", () => {
    const config = getOptimalConfig(64, { skipActiveProfile: true });
    expect(config.memory.totalAvailableMB).toBe(65536);
    expect(config.memory.llmPoolSizeMB).toBe(49152);
    expect(config.lmStudio.contextLength).toBe(65536);
    expect(config.recommended.builderContextLength).toBe(65536);
  });

  it("returns config for 36-47 GB", () => {
    const config = getOptimalConfig(36);
    expect(config.recommended.plannerModel).toBeDefined();
    expect(config.recommended.builderModel).toBeDefined();
    expect(config.recommended.plannerContextLength).toBe(32768);
  });

  it("returns medium config for 24-35 GB", () => {
    const config = getOptimalConfig(24);
    expect(config.lmStudio.contextLength).toBe(16384);
    expect(config.recommended.builderContextLength).toBe(16384);
  });

  it("returns smaller config for 16-23 GB", () => {
    const config = getOptimalConfig(16);
    expect(config.recommended.plannerTemperature).toBe(0.3);
    expect(config.lmStudio.batchSize).toBe(512);
  });

  it("returns minimal config for <16 GB", () => {
    const config = getOptimalConfig(8);
    expect(config.lmStudio.contextLength).toBe(8192);
    expect(config.lmStudio.batchSize).toBe(256);
    expect(config.recommended.builderContextLength).toBe(8192);
  });

  it("uses detected hardware when no argument provided", () => {
    const config = getOptimalConfig();
    expect(config).toBeDefined();
    expect(config.memory).toBeDefined();
  });

  it("boundary: exactly 48 GB returns high-end", () => {
    const config = getOptimalConfig(48);
    expect(config.memory.totalAvailableMB).toBe(49152);
  });

  it("boundary: exactly 16 GB returns 16GB tier", () => {
    const config = getOptimalConfig(16);
    expect(config.recommended.plannerTemperature).toBe(0.3);
  });
});

describe("APPLE_SILICON_CHIPS completeness", () => {
  const allChipKeys = [
    "m1", "m1-pro", "m1-max", "m1-ultra",
    "m2", "m2-pro", "m2-max", "m2-ultra",
    "m3", "m3-pro", "m3-max",
    "m4", "m4-pro", "m4-max",
    "m5", "m5-pro", "m5-max", "m5-ultra",
  ];

  it("contains ALL expected chip variants", () => {
    for (const key of allChipKeys) {
      expect(APPLE_SILICON_CHIPS[key]).toBeDefined();
    }
  });

  it("has no extra unexpected chip keys", () => {
    const actualKeys = Object.keys(APPLE_SILICON_CHIPS).sort();
    const expectedKeys = [...allChipKeys].sort();
    expect(actualKeys).toEqual(expectedKeys);
  });

  it("bandwidth increases from base to pro to max within M1 family", () => {
    expect(APPLE_SILICON_CHIPS["m1-pro"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m1"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m1-max"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m1-pro"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m1-ultra"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m1-max"].memoryBandwidthGBps);
  });

  it("bandwidth increases from base to pro to max within M2 family", () => {
    expect(APPLE_SILICON_CHIPS["m2-pro"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m2"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m2-max"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m2-pro"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m2-ultra"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m2-max"].memoryBandwidthGBps);
  });

  it("bandwidth increases from base to pro to max within M3 family", () => {
    expect(APPLE_SILICON_CHIPS["m3-pro"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m3"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m3-max"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m3-pro"].memoryBandwidthGBps);
  });

  it("bandwidth increases from base to pro to max within M4 family", () => {
    expect(APPLE_SILICON_CHIPS["m4-pro"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m4"].memoryBandwidthGBps);
    expect(APPLE_SILICON_CHIPS["m4-max"].memoryBandwidthGBps).toBeGreaterThan(APPLE_SILICON_CHIPS["m4-pro"].memoryBandwidthGBps);
  });

  it("GPU cores increase from base to pro to max within each family", () => {
    expect(APPLE_SILICON_CHIPS["m1-pro"].gpuCores).toBeGreaterThan(APPLE_SILICON_CHIPS["m1"].gpuCores);
    expect(APPLE_SILICON_CHIPS["m1-max"].gpuCores).toBeGreaterThan(APPLE_SILICON_CHIPS["m1-pro"].gpuCores);
    expect(APPLE_SILICON_CHIPS["m4-pro"].gpuCores).toBeGreaterThan(APPLE_SILICON_CHIPS["m4"].gpuCores);
    expect(APPLE_SILICON_CHIPS["m4-max"].gpuCores).toBeGreaterThan(APPLE_SILICON_CHIPS["m4-pro"].gpuCores);
  });
});

describe("getRecommendedModels edge cases", () => {
  it("returns valid models with exactly 4 GB (very low memory)", () => {
    const result = getRecommendedModels(4);
    expect(result.planner).toBeDefined();
    expect(result.builder).toBeDefined();
    expect(result.planner.id).toBeDefined();
    expect(result.builder.id).toBeDefined();
    expect(result.planner.name).toBeDefined();
    expect(result.builder.name).toBeDefined();
  });

  it("returns largest models with 128 GB (very high memory)", () => {
    const result = getRecommendedModels(128);
    const usable = Math.floor(128 * 0.85);
    expect(result.planner.memoryGB).toBeLessThanOrEqual(usable);
    expect(result.builder.memoryGB).toBeLessThanOrEqual(usable);
    const allPlanners = MODEL_CATALOG
      .filter(m => (m.role === "planner" || m.role === "both") && m.memoryGB <= usable)
      .sort((a, b) => b.memoryGB - a.memoryGB);
    expect(result.planner.id).toBe(allPlanners[0].id);
  });

  it("planner and builder are different models when memory allows", () => {
    const result = getRecommendedModels(64);
    expect(result.planner.id).not.toBe(result.builder.id);
  });

  it("alternatives do not include the chosen planner or builder", () => {
    const result = getRecommendedModels(32);
    const altIds = result.alternatives.map(a => a.id);
    expect(altIds).not.toContain(result.planner.id);
    expect(altIds).not.toContain(result.builder.id);
  });

  it("alternatives only contain models that fit in available memory", () => {
    const result = getRecommendedModels(16);
    const usable = Math.floor(16 * 0.85);
    for (const alt of result.alternatives) {
      expect(alt.memoryGB).toBeLessThanOrEqual(usable);
    }
  });
});

describe("matchLoadedModels scoring", () => {
  it("more specific match scores higher than generic match", () => {
    const result = matchLoadedModels(["qwen2.5-coder-32b-instruct"]);
    const match32b = result.allMatches.find(m => m.model.id === "qwen2.5-coder-32b");
    const match7b = result.allMatches.find(m => m.model.id === "qwen2.5-coder-7b");
    expect(match32b).toBeDefined();
    if (match32b && match7b) {
      expect(match32b.score).toBeGreaterThan(match7b.score);
    }
  });

  it("matches LM Studio-style model IDs with path prefix", () => {
    const result = matchLoadedModels(["bartowski/Qwen2.5-Coder-32B-Instruct-GGUF"]);
    expect(result.builderMatch).not.toBeNull();
    expect(result.builderMatch!.model.id).toBe("qwen2.5-coder-32b");
  });

  it("matches both planner and builder separately with multiple models", () => {
    const result = matchLoadedModels([
      "qwen2.5-coder-32b-instruct",
      "meta-llama-3.1-8b-instruct",
    ]);
    expect(result.builderMatch).not.toBeNull();
    expect(result.plannerMatch).not.toBeNull();
    expect(result.builderMatch!.model.role === "builder" || result.builderMatch!.model.role === "both").toBe(true);
    expect(result.plannerMatch!.model.role === "planner" || result.plannerMatch!.model.role === "both").toBe(true);
  });

  it("all matches have positive scores", () => {
    const result = matchLoadedModels(["qwen2.5-coder-14b-instruct"]);
    for (const match of result.allMatches) {
      expect(match.score).toBeGreaterThan(0);
    }
  });

  it("allMatches are sorted by score descending", () => {
    const result = matchLoadedModels(["qwen2.5-coder-32b-instruct"]);
    for (let i = 1; i < result.allMatches.length; i++) {
      expect(result.allMatches[i - 1].score).toBeGreaterThanOrEqual(result.allMatches[i].score);
    }
  });
});

describe("getOptimalConfig memory tier boundaries", () => {
  it("47 GB should NOT get the high-end config (< 48)", () => {
    const config = getOptimalConfig(47);
    expect(config.memory.totalAvailableMB).not.toBe(49152);
    expect(config.lmStudio.contextLength).not.toBe(65536);
  });

  it("35 GB should NOT get the 36+ tier", () => {
    const config35 = getOptimalConfig(35);
    const config36 = getOptimalConfig(36);
    expect(config35.lmStudio.contextLength).not.toBe(config36.lmStudio.contextLength);
    expect(config35.lmStudio.contextLength).toBe(16384);
  });

  it("23 GB should NOT get the 24+ tier", () => {
    const config23 = getOptimalConfig(23);
    const config24 = getOptimalConfig(24);
    expect(config23.recommended.plannerTemperature).toBe(0.3);
    expect(config23.recommended.builderTemperature).toBe(0.35);
    expect(config24.recommended.plannerTemperature).toBe(0.25);
    expect(config24.recommended.builderTemperature).toBe(0.3);
  });

  it("15 GB should NOT get the 16+ tier", () => {
    const config15 = getOptimalConfig(15);
    expect(config15.lmStudio.contextLength).toBe(8192);
    expect(config15.lmStudio.batchSize).toBe(256);
    expect(config15.recommended.builderContextLength).toBe(8192);
  });

  it("each tier boundary returns the correct tier config", () => {
    const config48 = getOptimalConfig(48);
    expect(config48.memory.totalAvailableMB).toBe(49152);
    expect(config48.lmStudio.contextLength).toBe(65536);

    const config36 = getOptimalConfig(36);
    expect(config36.recommended.plannerContextLength).toBe(32768);

    const config24 = getOptimalConfig(24);
    expect(config24.lmStudio.contextLength).toBe(16384);

    const config16 = getOptimalConfig(16);
    expect(config16.recommended.plannerTemperature).toBe(0.3);
    expect(config16.lmStudio.batchSize).toBe(512);
  });
});

describe("M4_PRO_OPTIMIZED derived values", () => {
  it("threads = max(4, floor(cpuCores * 0.75))", () => {
    const expected = Math.max(4, Math.floor(detectedHardware.cpuCores * 0.75));
    expect(M4_PRO_OPTIMIZED.lmStudio.threads).toBe(expected);
  });

  it("performanceCores = ceil(cpuCores * 0.7)", () => {
    const expected = Math.ceil(detectedHardware.cpuCores * 0.7);
    expect(M4_PRO_OPTIMIZED.hardware.performanceCores).toBe(expected);
  });

  it("efficiencyCores = floor(cpuCores * 0.3)", () => {
    const expected = Math.floor(detectedHardware.cpuCores * 0.3);
    expect(M4_PRO_OPTIMIZED.hardware.efficiencyCores).toBe(expected);
  });

  it("llmPoolSizeMB = round(totalMemoryGB * 0.75) * 1024", () => {
    const expected = Math.round(detectedHardware.totalMemoryGB * 0.75) * 1024;
    expect(M4_PRO_OPTIMIZED.memory.llmPoolSizeMB).toBe(expected);
  });

  it("performanceCores + efficiencyCores approximates total cpuCores", () => {
    const total = M4_PRO_OPTIMIZED.hardware.performanceCores + M4_PRO_OPTIMIZED.hardware.efficiencyCores;
    expect(total).toBe(detectedHardware.cpuCores);
  });

  it("totalAvailableMB = totalMemoryGB * 1024", () => {
    const expected = detectedHardware.totalMemoryGB * 1024;
    expect(M4_PRO_OPTIMIZED.memory.totalAvailableMB).toBe(expected);
  });

  it("unifiedMemoryGB matches detectedHardware.totalMemoryGB", () => {
    expect(M4_PRO_OPTIMIZED.hardware.unifiedMemoryGB).toBe(detectedHardware.totalMemoryGB);
  });
});

describe("getAppleSiliconOptimalThreads", () => {
  it("returns at least 4 threads without chip info", () => {
    const threads = getAppleSiliconOptimalThreads(null, 2);
    expect(threads).toBe(4);
  });

  it("returns floor(cores * 0.75) for non-Apple Silicon with many cores", () => {
    const threads = getAppleSiliconOptimalThreads(null, 12);
    expect(threads).toBe(9);
  });

  it("returns pCores - 1 for Apple Silicon", () => {
    const chip = APPLE_SILICON_CHIPS["m4-pro"];
    const threads = getAppleSiliconOptimalThreads(chip, 14);
    const pCores = Math.ceil(14 * 0.7);
    expect(threads).toBe(Math.max(4, pCores - 1));
  });

  it("never returns less than 4 for Apple Silicon", () => {
    const chip = APPLE_SILICON_CHIPS["m1"];
    const threads = getAppleSiliconOptimalThreads(chip, 4);
    expect(threads).toBeGreaterThanOrEqual(4);
  });
});

describe("getAppleSiliconOptimalBatchSize", () => {
  it("returns 512 without chip info", () => {
    expect(getAppleSiliconOptimalBatchSize(null, 32)).toBe(512);
  });

  it("returns 2048 for chips with bandwidth >= 400", () => {
    const chip = APPLE_SILICON_CHIPS["m1-max"];
    expect(chip.memoryBandwidthGBps).toBeGreaterThanOrEqual(400);
    expect(getAppleSiliconOptimalBatchSize(chip, 64)).toBe(2048);
  });

  it("returns 1024 for chips with bandwidth >= 200 and < 400", () => {
    const chip = APPLE_SILICON_CHIPS["m4-pro"];
    expect(chip.memoryBandwidthGBps).toBeGreaterThanOrEqual(200);
    expect(chip.memoryBandwidthGBps).toBeLessThan(400);
    expect(getAppleSiliconOptimalBatchSize(chip, 32)).toBe(1024);
  });

  it("returns 512 for chips with bandwidth >= 100 and < 200", () => {
    const chip = APPLE_SILICON_CHIPS["m4"];
    expect(chip.memoryBandwidthGBps).toBeGreaterThanOrEqual(100);
    expect(chip.memoryBandwidthGBps).toBeLessThan(200);
    expect(getAppleSiliconOptimalBatchSize(chip, 16)).toBe(512);
  });

  it("returns 256 for chips with bandwidth < 100", () => {
    const chip = APPLE_SILICON_CHIPS["m1"];
    expect(chip.memoryBandwidthGBps).toBeLessThan(100);
    expect(getAppleSiliconOptimalBatchSize(chip, 8)).toBe(256);
  });
});

describe("getAppleSiliconOptimalContextLength", () => {
  it("returns 65536 for non-Apple with >= 48GB", () => {
    expect(getAppleSiliconOptimalContextLength(null, 48)).toBe(65536);
  });

  it("returns 32768 for non-Apple with >= 24GB", () => {
    expect(getAppleSiliconOptimalContextLength(null, 24)).toBe(32768);
  });

  it("returns 16384 for non-Apple with >= 16GB", () => {
    expect(getAppleSiliconOptimalContextLength(null, 16)).toBe(16384);
  });

  it("returns 8192 for non-Apple with < 16GB", () => {
    expect(getAppleSiliconOptimalContextLength(null, 8)).toBe(8192);
  });

  it("returns 131072 for Apple Silicon with >= 96GB", () => {
    const chip = APPLE_SILICON_CHIPS["m2-ultra"];
    expect(getAppleSiliconOptimalContextLength(chip, 96)).toBe(131072);
  });

  it("returns 65536 for Apple Silicon with >= 64GB", () => {
    const chip = APPLE_SILICON_CHIPS["m4-max"];
    expect(getAppleSiliconOptimalContextLength(chip, 64)).toBe(65536);
  });

  it("returns 32768 for Apple Silicon with >= 36GB", () => {
    const chip = APPLE_SILICON_CHIPS["m3-max"];
    expect(getAppleSiliconOptimalContextLength(chip, 36)).toBe(32768);
  });

  it("returns 16384 for Apple Silicon with >= 24GB", () => {
    const chip = APPLE_SILICON_CHIPS["m3-pro"];
    expect(getAppleSiliconOptimalContextLength(chip, 24)).toBe(16384);
  });

  it("returns 8192 for Apple Silicon with < 24GB", () => {
    const chip = APPLE_SILICON_CHIPS["m1"];
    expect(getAppleSiliconOptimalContextLength(chip, 16)).toBe(8192);
  });
});

describe("getMemoryPressure", () => {
  it("returns required fields", () => {
    const pressure = getMemoryPressure();
    expect(pressure).toHaveProperty("level");
    expect(pressure).toHaveProperty("usedPercent");
    expect(pressure).toHaveProperty("freeMemoryGB");
    expect(pressure).toHaveProperty("totalMemoryGB");
    expect(pressure).toHaveProperty("recommendation");
  });

  it("level is one of normal, warning, critical", () => {
    const pressure = getMemoryPressure();
    expect(["normal", "warning", "critical"]).toContain(pressure.level);
  });

  it("usedPercent is between 0 and 100", () => {
    const pressure = getMemoryPressure();
    expect(pressure.usedPercent).toBeGreaterThanOrEqual(0);
    expect(pressure.usedPercent).toBeLessThanOrEqual(100);
  });

  it("totalMemoryGB is positive", () => {
    const pressure = getMemoryPressure();
    expect(pressure.totalMemoryGB).toBeGreaterThan(0);
  });

  it("freeMemoryGB is non-negative", () => {
    const pressure = getMemoryPressure();
    expect(pressure.freeMemoryGB).toBeGreaterThanOrEqual(0);
  });
});
