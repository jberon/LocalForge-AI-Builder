import OpenAI from "openai";
import { llmCircuitBreaker, CircuitOpenError } from "./lib/circuit-breaker";
import { getErrorMessage } from "./lib/errors";
import { TIMING, LIMITS, LLM, normalizeLocalEndpoint } from "./lib/constants";
import { getOptimalConfig } from "./lib/m4-pro-config";
import { bindVisitorContext, getVisitorContext, type VisitorCloudSettings } from "./lib/public-demo";
import { saveVisitorSettings } from "./lib/visitor-settings-store";

interface LLMClientConfig {
  endpoint: string;
  model?: string;
  temperature?: number;
}

interface StreamOptions {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  maxTokens?: number;
  onChunk?: (chunk: string) => void;
  signal?: AbortSignal; // Support request cancellation
  throttleMs?: number; // Optional chunk throttling interval (prevents UI flooding)
}

// SSE Chunk Throttler - prevents UI flooding on large outputs
class ChunkThrottler {
  private buffer: string = "";
  private lastFlush: number = 0;
  private readonly intervalMs: number;
  private readonly onFlush: (chunk: string) => void;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(intervalMs: number, onFlush: (chunk: string) => void) {
    this.intervalMs = intervalMs;
    this.onFlush = onFlush;
  }

  add(chunk: string): void {
    this.buffer += chunk;
    const now = Date.now();
    
    if (now - this.lastFlush >= this.intervalMs) {
      this.flush();
    } else if (!this.flushTimer) {
      // Schedule a flush for remaining buffer
      this.flushTimer = setTimeout(() => this.flush(), this.intervalMs);
    }
  }

  flush(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.buffer) {
      this.onFlush(this.buffer);
      this.buffer = "";
      this.lastFlush = Date.now();
    }
  }

  destroy(): void {
    this.flush();
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }
}

// ============================================================================
// M4 PRO CONFIGURATION - Tunable via environment variables
// ============================================================================
// These settings are optimized for MacBook Pro M4 Pro (14-core CPU, 20-core GPU, 48GB RAM)
// Adjust via environment variables without code changes

const LLM_CONFIG = {
  // SSE throttle interval (default 50ms = 20 updates/sec max to prevent UI flooding)
  throttleMs: parseInt(process.env.LLM_THROTTLE_MS || "50", 10),
  
  // Max concurrent LLM requests (LM Studio handles one at a time)
  maxConcurrent: parseInt(process.env.LLM_MAX_CONCURRENT || "1", 10),
  
  // Max queue size before rejecting new requests
  maxQueueSize: parseInt(process.env.LLM_MAX_QUEUE_SIZE || "20", 10),
  
  // Request timeout in milliseconds (5 minutes default for large local LLM generations)
  requestTimeoutMs: parseInt(process.env.LLM_REQUEST_TIMEOUT_MS || String(TIMING.LLM_REQUEST_TIMEOUT_MS), 10),
  
  // Chunk size for streaming responses (1KB default)
  streamChunkSize: parseInt(process.env.LLM_STREAM_CHUNK_SIZE || "1024", 10),
  
  // Default endpoint for LM Studio
  defaultEndpoint: process.env.LLM_DEFAULT_ENDPOINT || LLM.DEFAULT_ENDPOINT,
  
  // API key for local LM Studio
  apiKey: process.env.LLM_API_KEY || "lm-studio",
} as const;

// Export config for external access (debugging, UI display)
export function getLLMConfig() {
  return { ...LLM_CONFIG };
}

// Legacy constants for backward compatibility
const DEFAULT_THROTTLE_MS = LLM_CONFIG.throttleMs;
const DEFAULT_ENDPOINT = LLM_CONFIG.defaultEndpoint;
const LOCAL_API_KEY = LLM_CONFIG.apiKey;

const MAX_CLIENT_CACHE_SIZE = 10;
const clientCache = new Map<string, OpenAI>();

// ============================================================================
// CLOUD LLM PROVIDER SUPPORT
// ============================================================================

type CloudLLMSettings = VisitorCloudSettings;

// Check if Replit AI Integrations is available.
// A published deployment is a public URL with no accounts, so the owner's
// Replit AI credits are never offered there: visitors bring their own local
// model endpoint or cloud API key. Test Mode stays available in the workspace.
export function isReplitIntegrationAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.REPLIT_DEPLOYMENT === "1") return false;
  return !!(env.AI_INTEGRATIONS_OPENAI_API_KEY && env.AI_INTEGRATIONS_OPENAI_BASE_URL);
}

// Auto-enable test mode if Replit AI Integrations are available
// This ensures test mode persists across server restarts in Replit environment
let operatorCloudSettings: CloudLLMSettings = isReplitIntegrationAvailable() 
  ? { provider: "replit", model: "gpt-4o-mini", temperature: 0.7 }
  : { provider: "none" };

// In the public demo every request runs in a visitor context that carries
// that visitor's own settings. There is no fallback to the operator's (or any
// other visitor's) settings.
function currentSettings(): CloudLLMSettings {
  const visitor = getVisitorContext();
  if (visitor) return visitor.cloudSettings;
  return operatorCloudSettings;
}

function replaceCurrentSettings(next: CloudLLMSettings): void {
  const visitor = getVisitorContext();
  if (visitor) {
    // Visitors can never select the operator's Replit AI credits.
    visitor.cloudSettings = next.provider === "replit" ? { provider: "none" } : next;
  } else {
    operatorCloudSettings = next;
  }
}

export function getCloudSettings(): CloudLLMSettings {
  return { ...currentSettings() };
}

// Only this representation may be sent to the browser. Never return the key,
// even partially masked with its prefix/suffix.
export function getPublicCloudSettings() {
  const { provider, model, temperature, apiKey } = currentSettings();
  // A custom endpoint can itself contain credentials in its URL.
  return { provider, model, temperature, hasApiKey: !!apiKey };
}

export function setCloudSettings(settings: CloudLLMSettings): void {
  const cloudSettings = currentSettings();
  const sameProvider = settings.provider === cloudSettings.provider;
  const incomingKey = settings.apiKey;
  const changedCustomEndpoint = sameProvider && settings.provider === "custom"
    && settings.customEndpoint !== undefined && settings.customEndpoint !== cloudSettings.customEndpoint;
  // Empty/masked fields are the UI's "leave existing credential unchanged"
  // signal. A credential is never copied across providers or custom origins.
  const apiKey = incomingKey && incomingKey !== "********"
    ? incomingKey
    : sameProvider && !changedCustomEndpoint ? cloudSettings.apiKey : undefined;
  const customEndpoint = settings.customEndpoint?.trim() || (sameProvider ? cloudSettings.customEndpoint : undefined);
  replaceCurrentSettings({ ...settings, apiKey, customEndpoint });
}

/** Persists the current visitor's settings (no-op outside the public demo). */
export async function persistCloudSettings(): Promise<void> {
  const visitor = getVisitorContext();
  if (!visitor) return;
  await saveVisitorSettings(visitor.visitorId, visitor.cloudSettings);
}

export function isCloudProviderActive(): boolean {
  const cloudSettings = currentSettings();
  // Replit provider uses automatic env vars, no manual API key needed
  if (cloudSettings.provider === "replit") {
    return isReplitIntegrationAvailable();
  }
  return cloudSettings.provider !== "none" && !!cloudSettings.apiKey;
}

// Provider-specific endpoints
const CLOUD_ENDPOINTS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta",
  groq: "https://api.groq.com/openai/v1",
  together: "https://api.together.xyz/v1",
};

// Create cloud LLM client (OpenAI SDK compatible for most providers)
export function createCloudLLMClient(settings: CloudLLMSettings): OpenAI | null {
  // Handle Replit provider - uses automatic env vars
  if (settings.provider === "replit") {
    if (!isReplitIntegrationAvailable()) {
      return null;
    }
    return new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY!,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL!,
      timeout: LLM_CONFIG.requestTimeoutMs,
    });
  }

  if (settings.provider === "none" || !settings.apiKey) {
    return null;
  }

  const endpoint = settings.provider === "custom" 
    ? settings.customEndpoint 
    : CLOUD_ENDPOINTS[settings.provider];

  if (!endpoint) return null;

  // Anthropic uses different SDK, but for compatibility we use fetch wrapper
  // For OpenAI-compatible providers (Groq, Together), use OpenAI SDK
  if (settings.provider === "anthropic") {
    // Anthropic requires custom handling, return null for now
    // Full implementation would use @anthropic-ai/sdk
    return null;
  }

  return new OpenAI({
    apiKey: settings.apiKey,
    baseURL: endpoint,
    timeout: LLM_CONFIG.requestTimeoutMs,
  });
}

// Get active LLM client (cloud or local based on settings)
export function getActiveLLMClient(localSettings?: { endpoint?: string; model?: string; temperature?: number }): { client: OpenAI; isCloud: boolean; provider: string } {
  const cloudSettings = currentSettings();
  if (isCloudProviderActive()) {
    const cloudClient = createCloudLLMClient(cloudSettings);
    if (cloudClient) {
      return { 
        client: cloudClient, 
        isCloud: true, 
        provider: cloudSettings.provider 
      };
    }
  }
  
  // Fall back to local LM Studio
  const localClient = createLLMClient({
    endpoint: localSettings?.endpoint || LLM_CONFIG.defaultEndpoint,
    model: localSettings?.model,
    temperature: localSettings?.temperature,
  });
  
  return { client: localClient, isCloud: false, provider: "local" };
}

// Check cloud provider connection
export async function checkCloudConnection(): Promise<{ connected: boolean; provider: string; error?: string }> {
  const cloudSettings = currentSettings();
  if (!isCloudProviderActive()) {
    return { connected: false, provider: "none", error: "No cloud provider configured" };
  }

  try {
    const client = createCloudLLMClient(cloudSettings);
    if (!client) {
      return { connected: false, provider: cloudSettings.provider, error: "Client creation failed" };
    }

    // Use a minimal chat completion to verify connection
    // (models.list() returns 405 on Replit AI Integrations)
    const model = cloudSettings.model || "gpt-4o-mini";
    await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: "hi" }],
      max_tokens: 1,
    });
    return { connected: true, provider: cloudSettings.provider };
  } catch (error: unknown) {
    return { 
      connected: false, 
      provider: cloudSettings.provider, 
      error: getErrorMessage(error) || "Connection failed" 
    };
  }
}

// Request queue for enforcing concurrency limits (M4 Pro optimization)
interface QueuedRequest<T> {
  execute: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

function getDynamicMaxConcurrent(fallback: number): number {
  try {
    const cfg = getOptimalConfig();
    const v = cfg?.connection?.maxConcurrentRequests;
    if (typeof v === "number" && v > 0) return v;
  } catch {}
  return fallback;
}

export class RequestQueue {
  private queue: QueuedRequest<unknown>[] = [];
  private activeRequests = 0;
  private maxConcurrent: number;
  private readonly maxQueueSize: number;

  constructor(maxConcurrent = LLM_CONFIG.maxConcurrent, maxQueueSize = LLM_CONFIG.maxQueueSize) {
    this.maxConcurrent = maxConcurrent;
    this.maxQueueSize = maxQueueSize;
  }

  async enqueue<T>(execute: () => Promise<T>): Promise<T> {
    // Check if queue is full
    if (this.queue.length >= this.maxQueueSize) {
      throw new Error(`LLM request queue full (${this.maxQueueSize} pending). Please wait.`);
    }

    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        // Run under the caller's visitor, not whoever drains the queue.
        execute: bindVisitorContext(execute) as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.processQueue();
    });
  }

  private async processQueue(): Promise<void> {
    this.maxConcurrent = getDynamicMaxConcurrent(this.maxConcurrent);
    while (this.activeRequests < this.maxConcurrent && this.queue.length > 0) {
      const request = this.queue.shift();
      if (!request) break;
      this.activeRequests++;
      void (async () => {
        try {
          const result = await request.execute();
          request.resolve(result);
        } catch (error) {
          request.reject(error instanceof Error ? error : new Error(getErrorMessage(error)));
        } finally {
          this.activeRequests--;
          this.processQueue();
        }
      })();
    }
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  get activeCount(): number {
    return this.activeRequests;
  }
}

// Singleton request queue for LLM requests (enforces single concurrent request for LM Studio)
// Configuration via environment: LLM_MAX_CONCURRENT, LLM_MAX_QUEUE_SIZE
const llmRequestQueue = new RequestQueue(
  LLM_CONFIG.maxConcurrent,  // Default 1: LM Studio handles one request at a time
  LLM_CONFIG.maxQueueSize    // Default 20: Queue up to 20 requests for multi-panel actions
);

// Connection health state
interface ConnectionHealth {
  isHealthy: boolean;
  lastCheck: number;
  consecutiveFailures: number;
  lastError?: string;
}

const connectionHealth: ConnectionHealth = {
  isHealthy: false,
  lastCheck: 0,
  consecutiveFailures: 0,
};

export function getConnectionHealth(): ConnectionHealth {
  return { ...connectionHealth };
}

export function updateConnectionHealth(success: boolean, error?: string): void {
  connectionHealth.lastCheck = Date.now();
  if (success) {
    connectionHealth.isHealthy = true;
    connectionHealth.consecutiveFailures = 0;
    connectionHealth.lastError = undefined;
  } else {
    connectionHealth.consecutiveFailures++;
    connectionHealth.isHealthy = false;
    connectionHealth.lastError = error;
  }
}

export function createLLMClient(config: LLMClientConfig): OpenAI {
  const endpoint = normalizeLocalEndpoint(config.endpoint || DEFAULT_ENDPOINT);
  
  if (clientCache.has(endpoint)) {
    return clientCache.get(endpoint)!;
  }

  if (clientCache.size >= MAX_CLIENT_CACHE_SIZE) {
    const oldest = clientCache.keys().next().value;
    if (oldest) clientCache.delete(oldest);
  }

  const client = new OpenAI({
    baseURL: endpoint,
    apiKey: LOCAL_API_KEY,
    timeout: LLM_CONFIG.requestTimeoutMs,
    maxRetries: 2,
  });

  clientCache.set(endpoint, client);
  return client;
}

export async function streamCompletion(
  config: LLMClientConfig,
  options: StreamOptions
): Promise<string> {
  // Check circuit breaker before queuing
  if (!llmCircuitBreaker.isAvailable()) {
    const stats = llmCircuitBreaker.getStats();
    throw new CircuitOpenError(
      `LLM connection circuit is open. Retry in ${Math.ceil((stats.timeout - (Date.now() - stats.lastFailureTime)) / 1000)}s`
    );
  }

  // Queue the request to enforce concurrency limits (M4 Pro optimization)
  return llmRequestQueue.enqueue(async () => {
    return llmCircuitBreaker.execute(async () => {
      const { client, isCloud } = getActiveLLMClient(config);
      const startTime = Date.now();
    
      const requestedMaxTokens = options.maxTokens || LLM_DEFAULTS.maxTokens.fullStack;
      const profileCtx = (() => {
        try { return getOptimalConfig().lmStudio.contextLength; } catch { return 0; }
      })();
      const profileBudget = profileCtx > 0 ? Math.max(1024, Math.floor(profileCtx / 2)) : requestedMaxTokens;
      const maxTokens = isCloud ? requestedMaxTokens : Math.min(requestedMaxTokens, profileBudget);

      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => {
        timeoutController.abort();
      }, LLM_CONFIG.requestTimeoutMs);

      const combinedAborted = () =>
        options.signal?.aborted || timeoutController.signal.aborted;
      
      try {
        const stream = await client.chat.completions.create({
          model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : (config.model || "local-model"),
          messages: [
            { role: "system", content: options.systemPrompt },
            ...options.messages,
          ],
          temperature: config.temperature ?? 0.7,
          max_tokens: maxTokens,
          stream: true,
        });

        let fullContent = "";
        let tokenCount = 0;
        
        const throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
        const throttler = options.onChunk 
          ? new ChunkThrottler(throttleMs, options.onChunk)
          : null;

        try {
          for await (const chunk of stream) {
            if (combinedAborted()) {
              stream.controller?.abort();
              throw new Error(timeoutController.signal.aborted ? "Request timed out" : "Request cancelled");
            }
            
            const delta = chunk.choices[0]?.delta?.content || "";
            if (delta) {
              fullContent += delta;
              tokenCount++;
              throttler?.add(delta);
            }
          }
        } finally {
          throttler?.destroy();
          
          const durationMs = Date.now() - startTime;
          const estimatedTokens = Math.ceil(fullContent.length / 4);
          updateTelemetry(durationMs, estimatedTokens);
        }

        return fullContent;
      } finally {
        clearTimeout(timeoutId);
      }
    });
  });
}

export async function generateCompletion(
  config: LLMClientConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = LLM_DEFAULTS.maxTokens.quickApp
): Promise<string> {
  // Check circuit breaker before queuing
  if (!llmCircuitBreaker.isAvailable()) {
    const stats = llmCircuitBreaker.getStats();
    throw new CircuitOpenError(
      `LLM connection circuit is open. Retry in ${Math.ceil((stats.timeout - (Date.now() - stats.lastFailureTime)) / 1000)}s`
    );
  }

  // Queue the request to enforce concurrency limits (M4 Pro optimization)
  return llmRequestQueue.enqueue(async () => {
    return llmCircuitBreaker.execute(async () => {
      const { client, isCloud } = getActiveLLMClient(config);
      const startTime = Date.now();

      const profileCtx2 = (() => {
        try { return getOptimalConfig().lmStudio.contextLength; } catch { return 0; }
      })();
      const cappedMaxTokens = isCloud
        ? maxTokens
        : (profileCtx2 > 0
          ? Math.min(maxTokens, Math.max(1024, Math.floor(profileCtx2 / 2)))
          : maxTokens);
      const response = await client.chat.completions.create({
        model: isCloud ? (getCloudSettings().model || "gpt-4o-mini") : (config.model || "local-model"),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: config.temperature ?? 0.7,
        max_tokens: cappedMaxTokens,
      });

      const content = response.choices[0]?.message?.content || "";
      
      // Update performance telemetry
      const durationMs = Date.now() - startTime;
      const tokenCount = response.usage?.completion_tokens || Math.ceil(content.length / 4);
      updateTelemetry(durationMs, tokenCount);
      
      return content;
    });
  });
}

// Export queue status for monitoring
export function getLLMQueueStatus(): { pending: number; active: number } {
  return {
    pending: llmRequestQueue.pendingCount,
    active: llmRequestQueue.activeCount,
  };
}

// Extended queue telemetry for client-side backpressure handling
export function getExtendedQueueTelemetry(): {
  pending: number;
  active: number;
  maxQueueSize: number;
  utilizationPercent: number;
  isOverloaded: boolean;
} {
  const pending = llmRequestQueue.pendingCount;
  const maxSize = M4_PRO_CONFIG.concurrency.requestQueueSize;
  return {
    pending,
    active: llmRequestQueue.activeCount,
    maxQueueSize: maxSize,
    utilizationPercent: Math.round((pending / maxSize) * 100),
    isOverloaded: pending >= maxSize * 0.8, // 80% threshold
  };
}

// Runtime performance telemetry
interface PerformanceTelemetry {
  requestCount: number;
  totalTokens: number;
  totalDurationMs: number;
  avgTokensPerSecond: number;
  lastRequestMs: number;
  lastTokensPerSecond: number;
  warnings: string[];
}

const telemetry: PerformanceTelemetry = {
  requestCount: 0,
  totalTokens: 0,
  totalDurationMs: 0,
  avgTokensPerSecond: 0,
  lastRequestMs: 0,
  lastTokensPerSecond: 0,
  warnings: [],
};

export function updateTelemetry(durationMs: number, tokenCount: number): void {
  telemetry.requestCount++;
  telemetry.totalTokens += tokenCount;
  telemetry.totalDurationMs += durationMs;
  telemetry.lastRequestMs = durationMs;
  
  // Calculate tokens per second
  const tokensPerSecond = durationMs > 0 ? (tokenCount / durationMs) * 1000 : 0;
  telemetry.lastTokensPerSecond = tokensPerSecond;
  telemetry.avgTokensPerSecond = telemetry.totalDurationMs > 0 
    ? (telemetry.totalTokens / telemetry.totalDurationMs) * 1000 
    : 0;
  
  // Check performance thresholds
  telemetry.warnings = [];
  if (durationMs > M4_PRO_CONFIG.thresholds.warningLatencyMs) {
    telemetry.warnings.push(`Request took ${(durationMs / 1000).toFixed(1)}s (threshold: ${M4_PRO_CONFIG.thresholds.warningLatencyMs / 1000}s)`);
  }
  if (tokensPerSecond < M4_PRO_CONFIG.thresholds.minTokensPerSecond && tokenCount > 100) {
    telemetry.warnings.push(`Token rate ${tokensPerSecond.toFixed(1)}/s below minimum ${M4_PRO_CONFIG.thresholds.minTokensPerSecond}/s`);
  }
}

export function getTelemetry(): PerformanceTelemetry {
  return { ...telemetry };
}

export function resetTelemetry(): void {
  telemetry.requestCount = 0;
  telemetry.totalTokens = 0;
  telemetry.totalDurationMs = 0;
  telemetry.avgTokensPerSecond = 0;
  telemetry.lastRequestMs = 0;
  telemetry.lastTokensPerSecond = 0;
  telemetry.warnings = [];
}

// Extended queue status for backpressure UX
interface ExtendedQueueStatus {
  pending: number;
  active: number;
  maxQueueSize: number;
  utilizationPercent: number;
  isOverloaded: boolean;
  isFull: boolean;
}

function getFullQueueStatus(): ExtendedQueueStatus {
  const extended = getExtendedQueueTelemetry();
  return {
    ...getLLMQueueStatus(),
    maxQueueSize: extended.maxQueueSize,
    utilizationPercent: extended.utilizationPercent,
    isOverloaded: extended.isOverloaded,
    isFull: extended.pending >= extended.maxQueueSize,
  };
}

export async function checkConnection(endpoint: string): Promise<{
  connected: boolean;
  models?: string[];
  error?: string;
  telemetry?: PerformanceTelemetry;
  health?: ConnectionHealth;
  queueStatus?: ExtendedQueueStatus;
}> {
  try {
    const client = createLLMClient({ endpoint });
    const models = await client.models.list();
    const modelIds = models.data?.map((m) => m.id) || [];
    
    updateConnectionHealth(true);
    
    return {
      connected: true,
      models: modelIds,
      telemetry: getTelemetry(),
      health: getConnectionHealth(),
      queueStatus: getFullQueueStatus(),
    };
  } catch (error) {
    const message = error instanceof Error ? getErrorMessage(error) : "Unknown error";
    
    // Provide more helpful error messages
    let friendlyError = message;
    if (message.includes("ECONNREFUSED") || message.includes("fetch failed")) {
      friendlyError = "LM Studio is not running. Please start LM Studio and load a model.";
    } else if (message.includes("No models loaded")) {
      friendlyError = "LM Studio is running but no model is loaded. Please load a model in LM Studio.";
    } else if (message.includes("timeout")) {
      friendlyError = "Connection timed out. LM Studio may be busy or unresponsive.";
    }
    
    updateConnectionHealth(false, friendlyError);
    
    return {
      connected: false,
      error: friendlyError,
      health: getConnectionHealth(),
      queueStatus: getFullQueueStatus(),
    };
  }
}

export function clearClientCache(): void {
  clientCache.clear();
}

// Export circuit breaker for monitoring and control
export function getCircuitBreakerStatus(): {
  state: "closed" | "open" | "half-open";
  failures: number;
  lastFailureTime: number;
  isAvailable: boolean;
} {
  const stats = llmCircuitBreaker.getStats();
  return {
    state: stats.state,
    failures: stats.failures,
    lastFailureTime: stats.lastFailureTime,
    isAvailable: llmCircuitBreaker.isAvailable(),
  };
}

export function resetCircuitBreaker(): void {
  llmCircuitBreaker.reset();
}

export { CircuitOpenError } from "./lib/circuit-breaker";

// M4 Pro Performance Configuration
// MacBook Pro M4 Pro: 14-core CPU, 20-core GPU, 16-core Neural Engine, 48GB unified memory
export const M4_PRO_CONFIG = {
  memory: {
    maxModelSizeMB: 24576,         // 24GB for model weights (fits 30B quantized models on 36GB)
    maxContextMB: 8192,            // 8GB for model context (32K tokens)
    reservedSystemMB: 4096,        // 4GB for system + app overhead
  },
  concurrency: {
    maxParallelRequests: 1,        // LM Studio handles one request at a time
    requestQueueSize: 20,          // Queue up to 20 requests (multi-panel UX)
    streamingChunkSize: 1024,      // Optimal chunk size for streaming
  },
  lmStudioSettings: {
    gpuLayers: -1,                 // Use all GPU layers (Metal acceleration)
    contextLength: 32768,          // 32K context — safe for 36GB unified memory
    batchSize: 1024,               // Balanced batch size for M4 Pro GPU
    threads: 12,                   // Leave 2 cores for system (14-core CPU)
    flashAttention: true,          // Enable flash attention if supported
    mmap: true,                    // Memory-mapped file loading
  },
  thresholds: {
    warningLatencyMs: TIMING.MEDIUM_TIMEOUT_MS,       // Warn if request takes > 30s
    errorLatencyMs: TIMING.LONG_TIMEOUT_MS,        // Error if request takes > 2min
    minTokensPerSecond: 15,        // Minimum acceptable speed for M4 Pro
    targetTokensPerSecond: 30,     // Target speed for optimal experience
  },
  circuitBreaker: {
    failureThreshold: 3,           // Open after 3 consecutive failures
    successThreshold: 2,           // Close after 2 consecutive successes
    timeout: TIMING.MEDIUM_TIMEOUT_MS,                // Retry after 30 seconds
  },
} as const;

// Optimized for Mac M4 Pro with 36GB unified memory
export const LLM_DEFAULTS = {
  temperature: {
    planner: 0.2,      // Lower for structured, deterministic planning
    builder: 0.4,      // Slightly lower for more consistent code generation
    creative: 0.7,     // Keep higher for exploratory features
    deterministic: 0.1,// Near-zero for precise, repeatable outputs
    refine: 0.3,       // Low temp for careful code modifications
  },
  maxTokens: {
    quickApp: 8192,    // 2x increase - single component apps
    fullStack: 16384,  // 2x increase - complete applications
    production: 32768, // 2x increase - enterprise-grade apps
    plan: 4096,        // 2x increase - detailed planning
    analysis: 2048,    // For intent detection and analysis
  },
  // Recommended models for 48GB M4 Pro (sorted by capability)
  recommendedModels: {
    coding: [
      "qwen2.5-coder-32b-instruct",    // Best balance of speed/quality
      "deepseek-coder-v2-lite-instruct", // Fast, excellent for code
      "codellama-34b-instruct",         // Strong code generation
    ],
    general: [
      "qwen2.5-32b-instruct",          // Excellent all-around
      "llama-3.1-70b-instruct-q4",     // High quality, fits in 48GB
      "mistral-large-instruct-2407",   // Good reasoning
    ],
    fast: [
      "qwen2.5-coder-7b-instruct",     // Very fast, good quality
      "deepseek-coder-6.7b-instruct",  // Lightweight, responsive
      "codellama-7b-instruct",         // Quick iterations
    ],
  },
  // Context window recommendations based on model size
  contextWindows: {
    "7b": 8192,
    "13b": 16384,
    "32b": 32768,
    "70b": 16384,  // Lower due to memory constraints
  },
} as const;
