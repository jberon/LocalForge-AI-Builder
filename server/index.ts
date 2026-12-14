import "dotenv/config";
import { runStartupChecks } from "./lib/startup-check";
import { getErrorMessage } from "./lib/errors";
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { securityHeaders } from "./middleware/security";
import { getListenConfig, localAccess } from "./middleware/local-access";
import logger from "./lib/logger";
import { setupGracefulShutdown } from "./lib/graceful-shutdown";
import { heapMonitorService } from "./services/heap-monitor.service";
import { parallelAgentQueue } from "./services/parallel-agent-queue.service";
import { webhookDeliveryService } from "./services/webhook-delivery.service";
import { seedFeatureData } from "./seed-features";
import { isPublicDemo } from "./lib/public-demo";
import { installGuardedGlobalFetch, SsrfBlockedError } from "./lib/ssrf-guard";

// Public demo: visitors supply model endpoints, so every outbound fetch must
// refuse private, loopback, link-local and metadata addresses.
if (isPublicDemo()) installGuardedGlobalFetch();

const app = express();
const httpServer = createServer(app);
const listenConfig = getListenConfig({
  PORT: process.env.PORT,
  REPL_ID: process.env.REPL_ID,
});

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// Published deployments sit behind Replit's proxy; without this every visitor
// shares the proxy's address and IP-keyed rate limits become global.
if (isPublicDemo()) app.set("trust proxy", true);

app.use(securityHeaders);
// Run before body parsing, routes, static files and Vite's catch-all.
app.use(localAccess(listenConfig));

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
    limit: "10mb",
  }),
);

app.use(express.urlencoded({ extended: false, limit: "10mb" }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  logger.info(`[${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      // API bodies can contain credentials, generated code, and user data.
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  await runStartupChecks();

  await registerRoutes(httpServer, app);

  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SsrfBlockedError) {
      logger.warn("Blocked outbound request", { path: _req.path, error: err.message });
      if (!res.headersSent) res.status(400).json({ error: err.message, code: err.code });
      return;
    }
    interface HttpError extends Error { status?: number; statusCode?: number; }
    const httpErr = err as HttpError;
    const status = httpErr.status || httpErr.statusCode || 500;

    logger.error("Unhandled route error", {
      method: _req.method,
      path: _req.path,
      error: getErrorMessage(err),
    });

    if (!res.headersSent) {
      res.status(status).json({ error: "Internal server error" });
    }
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // Both development and production are private by default. Replit's preview
  // proxy requires its own explicitly detected all-interface mode.
  const { port, host } = listenConfig;
  
  setupGracefulShutdown({
    httpServer,
    beforeShutdown: () => {
      webhookDeliveryService.stopRetryLoop();
    },
  });
  heapMonitorService.start(30_000);
  webhookDeliveryService.startRetryLoop(30_000);

  seedFeatureData().catch(err => {
    logger.error(`Failed to seed feature data: ${getErrorMessage(err)}`);
  });

  httpServer.listen(port, host, () => {
    log(`serving on ${host}:${port}`);
    parallelAgentQueue.restoreJobsFromDb().then(count => {
      if (count > 0) logger.info(`Restored ${count} agent jobs from previous session`);
    }).catch(err => {
      logger.error(`Failed to restore agent jobs: ${getErrorMessage(err)}`);
    });
  });

})();
