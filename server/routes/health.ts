import { Router } from "express";
import { checkConnection, isCloudProviderActive, checkCloudConnection, getCloudSettings } from "../llm-client";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { healthAlertsService } from "../services/health-alerts.service";
import { TIMING, LLM, normalizeLocalEndpoint } from "../lib/constants";
import { resilienceService } from "../services/resilience.service";
import { contextPruningService } from "../services/context-manager.service";
import { heapMonitorService } from "../services/heap-monitor.service";
import { asyncHandler } from "../lib/async-handler";
import { getErrorMessage } from "../lib/errors";
import logger from "../lib/logger";
import { metricsCollector } from "../lib/metrics";
import { serviceRegistry } from "../lib/service-registry";
import { llmCacheService } from "../services/llm-cache.service";
import { conversationMemoryService } from "../services/conversation-memory.service";
import { sseConnectionManager } from "../lib/sse";

const router = Router();

async function checkDatabase(): Promise<{ connected: boolean; latencyMs: number }> {
  if (!db) {
    return { connected: false, latencyMs: -1 };
  }
  try {
    const start = Date.now();
    await db.execute(sql`SELECT 1`);
    return { connected: true, latencyMs: Date.now() - start };
  } catch (e: unknown) {
    logger.debug("Database health check failed", { error: getErrorMessage(e) });
    return { connected: false, latencyMs: -1 };
  }
}

async function checkLmStudio(endpointOverride?: string): Promise<{ connected: boolean; latencyMs: number; provider: string; error?: string }> {
  try {
    const start = Date.now();
    if (isCloudProviderActive()) {
      const cloudResult = await checkCloudConnection();
      const settings = getCloudSettings();
      return {
        connected: cloudResult.connected,
        latencyMs: Date.now() - start,
        provider: settings.provider,
        ...(cloudResult.error && { error: cloudResult.error }),
      };
    }
    const endpoint = normalizeLocalEndpoint(endpointOverride || process.env.LM_STUDIO_ENDPOINT || LLM.DEFAULT_ENDPOINT);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMING.HEALTH_CHECK_TIMEOUT_MS);
    try {
      const response = await fetch(`${endpoint}/models`, { signal: controller.signal });
      clearTimeout(timeout);
      return {
        connected: response.ok,
        latencyMs: Date.now() - start,
        provider: "local",
        ...(!response.ok && { error: `HTTP ${response.status}` }),
      };
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      const result = await checkConnection(endpoint);
      return {
        connected: result.connected,
        latencyMs: Date.now() - start,
        provider: "local",
        ...(result.error && { error: result.error }),
      };
    }
  } catch (error: unknown) {
    return { connected: false, latencyMs: -1, provider: "unknown", error: getErrorMessage(error) };
  }
}

function getCacheSizes(): Record<string, number> {
  const caches: Record<string, number> = {};
  try {
    const llmStats = llmCacheService.getStats();
    caches.llmCache = llmStats.cacheSize;
    caches.llmPendingRequests = llmStats.pendingRequests;
  } catch { logger.debug("LLM cache service not initialized"); }
  try {
    const memStats = conversationMemoryService.getStats();
    caches.conversationMemoryProjects = memStats.projectsTracked;
  } catch { logger.debug("Conversation memory service not initialized"); }
  caches.registeredServices = serviceRegistry.getCount();
  const sseStats = sseConnectionManager.getStats();
  caches.sseConnections = sseStats.active;
  caches.sseMaxConnections = sseStats.max;
  return caches;
}

router.get("/", asyncHandler(async (req, res) => {
  const startTime = Date.now();
  
  const checks: Record<string, { status: "healthy" | "unhealthy" | "degraded"; latencyMs?: number; error?: string }> = {};
  
  const [dbResult, llmResult] = await Promise.all([
    checkDatabase(),
    checkLmStudio(req.query.endpoint as string | undefined),
  ]);

  if (!db) {
    checks.database = { status: "degraded", error: "Using in-memory storage" };
  } else if (dbResult.connected) {
    checks.database = { status: "healthy", latencyMs: dbResult.latencyMs };
  } else {
    checks.database = { status: "unhealthy", error: "Database connection failed" };
  }

  checks.llm = {
    status: llmResult.connected ? "healthy" : "degraded",
    latencyMs: llmResult.latencyMs,
    ...(llmResult.error && { error: llmResult.error }),
  };
  
  const overallStatus = Object.values(checks).every(c => c.status === "healthy") 
    ? "healthy" 
    : Object.values(checks).some(c => c.status === "unhealthy")
      ? "unhealthy"
      : "degraded";
  
  const statusCode = overallStatus === "unhealthy" ? 503 : 200;

  const cacheSizes = getCacheSizes();
  
  res.status(statusCode).json({
    status: overallStatus,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.APP_VERSION || process.env.npm_package_version || "1.0.0",
    responseTimeMs: Date.now() - startTime,
    checks,
    caches: cacheSizes,
  });
}));

router.get("/ready", asyncHandler(async (req, res) => {
  const dbResult = await checkDatabase();
  const servicesReady = serviceRegistry.getCount() > 0;

  if (!db) {
    if (servicesReady) {
      res.json({ ready: true, mode: "memory", services: serviceRegistry.getCount() });
    } else {
      res.status(503).json({ ready: false, error: "Critical services not initialized" });
    }
    return;
  }
  
  if (dbResult.connected && servicesReady) {
    res.json({ ready: true, dbLatencyMs: dbResult.latencyMs, services: serviceRegistry.getCount() });
  } else {
    const errors: string[] = [];
    if (!dbResult.connected) errors.push("Database not ready");
    if (!servicesReady) errors.push("Critical services not initialized");
    res.status(503).json({ ready: false, errors });
  }
}));

router.get("/live", asyncHandler(async (_req, res) => {
  res.json({ alive: true, timestamp: Date.now(), pid: process.pid });
}));

router.get("/dashboard", asyncHandler(async (req, res) => {
  const startTime = Date.now();
  
  const memUsage = process.memoryUsage();
  const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(memUsage.heapTotal / 1024 / 1024);
  const rssMB = Math.round(memUsage.rss / 1024 / 1024);
  
  const healthStatus = healthAlertsService.getHealthStatus();
  const alerts = healthAlertsService.getAlerts({ limit: 20 });
  
  const resilienceStats = resilienceService.getStats();
  
  const tokenStats = contextPruningService.getEstimationStats();
  
  let dbStatus = { connected: false, latencyMs: 0 };
  if (db) {
    try {
      const dbStart = Date.now();
      await db.execute(sql`SELECT 1`);
      dbStatus = { connected: true, latencyMs: Date.now() - dbStart };
    } catch (e: unknown) {
      logger.debug("Readiness probe check failed", { error: getErrorMessage(e) });
      dbStatus = { connected: false, latencyMs: 0 };
    }
  }
  
  let llmStatus = { connected: false, latencyMs: 0, provider: "local", isCloud: false };
  try {
    const llmStart = Date.now();
    if (isCloudProviderActive()) {
      const cloudResult = await checkCloudConnection();
      const settings = getCloudSettings();
      llmStatus = { 
        connected: cloudResult.connected, 
        latencyMs: Date.now() - llmStart,
        provider: settings.provider,
        isCloud: true,
      };
    } else {
      const endpoint = (req.query.endpoint as string) || LLM.DEFAULT_ENDPOINT;
      const result = await checkConnection(endpoint);
      llmStatus = { 
        connected: result.connected, 
        latencyMs: Date.now() - llmStart,
        provider: "local",
        isCloud: false,
      };
    }
  } catch (e: unknown) {
    logger.warn("Failed to collect metrics", { error: getErrorMessage(e) });
    llmStatus = { connected: false, latencyMs: 0, provider: "unknown", isCloud: false };
  }
  
  res.json({
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
    responseTimeMs: Date.now() - startTime,
    
    memory: {
      heapUsedMB,
      heapTotalMB,
      rssMB,
      heapUsagePercent: Math.round((heapUsedMB / heapTotalMB) * 100),
    },
    
    services: {
      database: dbStatus,
      llm: llmStatus,
    },
    
    health: {
      status: healthStatus.overall,
      components: healthStatus.components,
      lastUpdated: healthStatus.lastUpdated,
    },
    
    resilience: {
      circuitBreakers: resilienceStats.circuitBreakers,
      bulkheads: resilienceStats.bulkheads,
    },
    
    tokenEstimation: {
      samples: tokenStats.samples,
      avgRatio: tokenStats.avgRatio.toFixed(2),
      totalEstimated: tokenStats.totalEstimated,
    },
    
    recentAlerts: alerts.map(a => ({
      id: a.id,
      type: a.type,
      message: a.message,
      severity: a.severity,
      timestamp: a.timestamp,
    })),
  });
}));

router.get("/heap", asyncHandler(async (req, res) => {
  const stats = heapMonitorService.getStats();
  res.json(stats);
}));

router.get("/metrics", asyncHandler(async (req, res) => {
  res.json(metricsCollector.getMetrics());
}));

router.post("/services", asyncHandler(async (req, res) => {
  const { serperApiKey } = req.body || {};
  const serperConfigured = !!serperApiKey;
  let serperReachable = false;

  if (serperConfigured) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const response = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": serperApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: "test", num: 1 }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      serperReachable = response.ok;
    } catch {
      serperReachable = false;
    }
  }

  const cloudSettings = getCloudSettings();
  const cloudActive = cloudSettings.provider !== "none";
  let cloudReachable = false;
  if (cloudActive) {
    try {
      const result = await checkCloudConnection();
      cloudReachable = result.connected;
    } catch {
      cloudReachable = false;
    }
  }

  res.json({
    serper: { configured: serperConfigured, reachable: serperReachable },
    cloud: { active: cloudActive, provider: cloudSettings.provider, reachable: cloudReachable },
  });
}));

export default router;
