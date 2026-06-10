import "dotenv/config";
import { runStartupChecks } from "./lib/startup-check";
import { getErrorMessage } from "./lib/errors";
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { securityHeaders } from "./middleware/security";
import logger from "./lib/logger";
import { setupGracefulShutdown } from "./lib/graceful-shutdown";
import { heapMonitorService } from "./services/heap-monitor.service";
import { parallelAgentQueue } from "./services/parallel-agent-queue.service";
import { webhookDeliveryService } from "./services/webhook-delivery.service";
import { seedFeatureData } from "./seed-features";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(securityHeaders);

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
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        const jsonStr = JSON.stringify(capturedJsonResponse);
        logLine += ` :: ${jsonStr.length > 500 ? jsonStr.slice(0, 500) + "...[truncated]" : jsonStr}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  await runStartupChecks();

  await registerRoutes(httpServer, app);

  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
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

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  
  // In production (desktop app), bind to localhost only for security
  // In development, bind to 0.0.0.0 for external access
  const host = process.env.NODE_ENV === "production" ? "127.0.0.1" : "0.0.0.0";
  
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
