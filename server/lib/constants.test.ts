import { describe, it, expect } from "vitest";
import { TIMING, LLM, LIMITS, normalizeLocalEndpoint } from "./constants";

describe("TIMING", () => {
  it("exports expected timing constants", () => {
    expect(TIMING.CLEANUP_INTERVAL_MS).toBe(60_000);
    expect(TIMING.EVICTION_INTERVAL_MS).toBe(30_000);
    expect(TIMING.HEALTH_CHECK_INTERVAL_MS).toBe(60_000);
    expect(TIMING.KEEPALIVE_INTERVAL_MS).toBe(30_000);
    expect(TIMING.POLLING_INTERVAL_MS).toBe(5_000);
    expect(TIMING.RETRY_BASE_DELAY_MS).toBe(1_000);
    expect(TIMING.RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(TIMING.REJECTION_WINDOW_MS).toBe(60_000);
    expect(TIMING.SHORT_TIMEOUT_MS).toBe(5_000);
    expect(TIMING.HEALTH_CHECK_TIMEOUT_MS).toBe(2_000);
    expect(TIMING.MEDIUM_TIMEOUT_MS).toBe(30_000);
    expect(TIMING.LONG_TIMEOUT_MS).toBe(120_000);
    expect(TIMING.LLM_REQUEST_TIMEOUT_MS).toBe(300_000);
    expect(TIMING.CACHE_TTL_MS).toBe(300_000);
    expect(TIMING.KV_CACHE_TTL_MS).toBe(1_800_000);
    expect(TIMING.SESSION_TIMEOUT_MS).toBe(300_000);
    expect(TIMING.STATS_WINDOW_MS).toBe(3_600_000);
    expect(TIMING.SLOT_TIMEOUT_MS).toBe(600_000);
    expect(TIMING.AUTOSAVE_INTERVAL_MS).toBe(30_000);
    expect(TIMING.PROMPT_CACHE_TTL_MS).toBe(60_000);
    expect(TIMING.DB_IDLE_TIMEOUT_MS).toBe(30_000);
    expect(TIMING.DB_CONNECTION_TIMEOUT_MS).toBe(5_000);
  });

  it("all values are positive numbers", () => {
    for (const value of Object.values(TIMING)) {
      expect(value).toBeGreaterThan(0);
      expect(typeof value).toBe("number");
    }
  });
});

describe("LLM", () => {
  it("has DEFAULT_ENDPOINT", () => {
    expect(LLM.DEFAULT_ENDPOINT).toBe("http://localhost:1234/v1");
  });
});

describe("normalizeLocalEndpoint", () => {
  it("appends /v1 to a bare host (the LM Studio 'wrong endpoint' bug)", () => {
    expect(normalizeLocalEndpoint("http://localhost:1234")).toBe("http://localhost:1234/v1");
  });

  it("appends /v1 to a bare host with a trailing slash", () => {
    expect(normalizeLocalEndpoint("http://localhost:1234/")).toBe("http://localhost:1234/v1");
  });

  it("leaves an endpoint that already includes /v1 unchanged", () => {
    expect(normalizeLocalEndpoint("http://localhost:1234/v1")).toBe("http://localhost:1234/v1");
  });

  it("trims a trailing slash from an endpoint that already includes /v1", () => {
    expect(normalizeLocalEndpoint("http://localhost:1234/v1/")).toBe("http://localhost:1234/v1");
  });

  it("preserves a non-/v1 versioned or api path (conservative, idempotent)", () => {
    expect(normalizeLocalEndpoint("http://localhost:1234/api/v0")).toBe("http://localhost:1234/api/v0");
    expect(normalizeLocalEndpoint("http://localhost:11434/v1")).toBe("http://localhost:11434/v1");
  });

  it("falls back to the default endpoint for empty or whitespace input", () => {
    expect(normalizeLocalEndpoint("")).toBe(LLM.DEFAULT_ENDPOINT);
    expect(normalizeLocalEndpoint("   ")).toBe(LLM.DEFAULT_ENDPOINT);
    expect(normalizeLocalEndpoint(undefined)).toBe(LLM.DEFAULT_ENDPOINT);
    expect(normalizeLocalEndpoint(null)).toBe(LLM.DEFAULT_ENDPOINT);
  });

  it("trims surrounding whitespace before normalizing", () => {
    expect(normalizeLocalEndpoint("  http://localhost:1234  ")).toBe("http://localhost:1234/v1");
  });
});

describe("LIMITS", () => {
  it("exports expected limit constants", () => {
    expect(LIMITS.MAX_RETRIES).toBe(5);
    expect(LIMITS.MAX_CACHE_ENTRIES).toBe(1_000);
    expect(LIMITS.CIRCUIT_BREAKER_FAILURE_THRESHOLD).toBe(3);
    expect(LIMITS.CIRCUIT_BREAKER_SUCCESS_THRESHOLD).toBe(2);
    expect(LIMITS.MAX_METRICS_ENTRIES).toBe(1_000);
  });

  it("all values are positive numbers", () => {
    for (const value of Object.values(LIMITS)) {
      expect(value).toBeGreaterThan(0);
      expect(typeof value).toBe("number");
    }
  });
});
