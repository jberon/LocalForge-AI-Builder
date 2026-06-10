export const TIMING = {
  CLEANUP_INTERVAL_MS: 60_000,       // 1 minute - cache/session cleanup cycles
  EVICTION_INTERVAL_MS: 30_000,      // 30 seconds - stale session eviction
  HEALTH_CHECK_INTERVAL_MS: 60_000,  // 1 minute - health monitoring
  KEEPALIVE_INTERVAL_MS: 30_000,     // 30 seconds - SSE heartbeat
  POLLING_INTERVAL_MS: 5_000,        // 5 seconds - SSE resource polling
  RETRY_BASE_DELAY_MS: 1_000,        // 1 second - base retry delay
  RATE_LIMIT_WINDOW_MS: 60_000,      // 1 minute - rate limit window
  REJECTION_WINDOW_MS: 60_000,       // 1 minute - unhandled rejection window
  SHORT_TIMEOUT_MS: 5_000,           // 5 seconds - quick operations / graceful shutdown
  HEALTH_CHECK_TIMEOUT_MS: 2_000,    // 2 seconds - health check probe
  MEDIUM_TIMEOUT_MS: 30_000,         // 30 seconds - circuit breaker / LLM warning threshold
  LONG_TIMEOUT_MS: 120_000,          // 2 minutes - generation tasks / error threshold
  LLM_REQUEST_TIMEOUT_MS: 300_000,   // 5 minutes - LLM request timeout
  CACHE_TTL_MS: 300_000,             // 5 minutes - general cache TTL
  KV_CACHE_TTL_MS: 1_800_000,        // 30 minutes - KV cache / graph TTL
  SESSION_TIMEOUT_MS: 300_000,       // 5 minutes - streaming session timeout
  STATS_WINDOW_MS: 3_600_000,        // 1 hour - stats/metrics time window
  SLOT_TIMEOUT_MS: 600_000,          // 10 minutes - model pool slot timeout
  AUTOSAVE_INTERVAL_MS: 30_000,      // 30 seconds - checkpoint auto-save
  PROMPT_CACHE_TTL_MS: 60_000,       // 1 minute - prompt hash cache TTL
  DB_IDLE_TIMEOUT_MS: 30_000,        // 30 seconds - database idle timeout
  DB_CONNECTION_TIMEOUT_MS: 5_000,   // 5 seconds - database connection timeout
} as const;

export const LLM = {
  DEFAULT_ENDPOINT: "http://localhost:1234/v1",
} as const;

/**
 * Normalize a local OpenAI-compatible endpoint (LM Studio, Ollama, etc.) so it
 * includes the required `/v1` base path.
 *
 * LM Studio only serves its OpenAI-compatible API under `/v1/*`. A bare host
 * like `http://localhost:1234` makes the OpenAI SDK call `/chat/completions`
 * and `/models`, which LM Studio answers with "Unexpected endpoint ... Returning
 * 200 anyway" — an empty 200 that silently breaks code generation. Users
 * routinely paste the bare server address shown in LM Studio, so we repair it
 * here instead of failing silently.
 *
 * Idempotent: endpoints that already carry a path (e.g. `/v1`, `/api/v1`) are
 * returned unchanged apart from trailing-slash trimming.
 */
export function normalizeLocalEndpoint(endpoint?: string | null): string {
  const raw = (endpoint ?? "").trim();
  if (!raw) return LLM.DEFAULT_ENDPOINT;
  try {
    const url = new URL(raw);
    const path = url.pathname.replace(/\/+$/, "");
    url.pathname = path === "" || path === "/" ? "/v1" : path;
    return url.toString().replace(/\/+$/, "");
  } catch {
    // Not a parseable absolute URL — best-effort string handling.
    const trimmed = raw.replace(/\/+$/, "");
    return /\/(v\d+|api)(\/|$)/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
  }
}

export const LIMITS = {
  MAX_RETRIES: 5,
  MAX_CACHE_ENTRIES: 1_000,          // max entries for managed maps / caches
  CIRCUIT_BREAKER_FAILURE_THRESHOLD: 3,
  CIRCUIT_BREAKER_SUCCESS_THRESHOLD: 2,
  MAX_METRICS_ENTRIES: 1_000,        // performance profiler max metrics
} as const;
