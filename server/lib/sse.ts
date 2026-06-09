import { Request, Response } from "express";
import logger from "./logger";
import { TIMING } from "./constants";

export interface SSEConnection {
  id: string;
  send(event: string, data: unknown): void;
  sendData(data: unknown): void;
  sendError(message: string, code?: string): void;
  close(): void;
  onClose(callback: () => void): void;
  isConnected(): boolean;
}

const MAX_SSE_CONNECTIONS = 100;
const MAX_SSE_PER_USER = 10;
const STALE_CHECK_INTERVAL_MS = 60_000;
const STALE_THRESHOLD_MS = 10 * 60 * 1000;

let connectionIdCounter = 0;

class SSEConnectionManager {
  private connections = new Map<string, { connectedAt: number; lastActivity: number; label?: string; userKey?: string; close: () => void }>();
  private userConnectionCounts = new Map<string, number>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.cleanupTimer = setInterval(() => this.cleanupStale(), STALE_CHECK_INTERVAL_MS);
  }

  register(id: string, label: string | undefined, closeFn: () => void, userKey?: string): boolean {
    if (userKey) {
      const userCount = this.userConnectionCounts.get(userKey) || 0;
      if (userCount >= MAX_SSE_PER_USER) {
        logger.warn(`SSE per-user limit reached for ${userKey} (${userCount}/${MAX_SSE_PER_USER}), rejecting: ${label}`);
        return false;
      }
    }

    if (this.connections.size >= MAX_SSE_CONNECTIONS) {
      const oldest = this.getOldestInactive();
      if (oldest) {
        logger.info(`SSE evicting stale connection: ${oldest}`);
        const conn = this.connections.get(oldest);
        conn?.close();
        this.removeConnection(oldest);
      } else {
        return false;
      }
    }

    const now = Date.now();
    this.connections.set(id, { connectedAt: now, lastActivity: now, label, userKey, close: closeFn });
    if (userKey) {
      this.userConnectionCounts.set(userKey, (this.userConnectionCounts.get(userKey) || 0) + 1);
    }
    return true;
  }

  private removeConnection(id: string): void {
    const conn = this.connections.get(id);
    if (conn?.userKey) {
      const count = this.userConnectionCounts.get(conn.userKey) || 0;
      if (count <= 1) {
        this.userConnectionCounts.delete(conn.userKey);
      } else {
        this.userConnectionCounts.set(conn.userKey, count - 1);
      }
    }
    this.connections.delete(id);
  }

  recordActivity(id: string): void {
    const conn = this.connections.get(id);
    if (conn) conn.lastActivity = Date.now();
  }

  unregister(id: string): void {
    this.removeConnection(id);
  }

  getStats(): { active: number; max: number } {
    return { active: this.connections.size, max: MAX_SSE_CONNECTIONS };
  }

  closeAll(): void {
    for (const [id, conn] of Array.from(this.connections.entries())) {
      try { conn.close(); } catch (err) {
        logger.debug(`SSE close failed for connection ${id} (non-blocking)`, { error: err });
      }
    }
    this.connections.clear();
  }

  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.closeAll();
  }

  private cleanupStale(): void {
    const now = Date.now();
    const staleIds: string[] = [];
    for (const [id, conn] of Array.from(this.connections.entries())) {
      if (now - conn.lastActivity > STALE_THRESHOLD_MS) {
        logger.info(`SSE cleaning up stale connection ${id} (label: ${conn.label})`);
        try { conn.close(); } catch (err) {
          logger.debug(`SSE close failed for stale connection ${id} (non-blocking)`, { error: err });
        }
        staleIds.push(id);
      }
    }
    for (const id of staleIds) {
      this.removeConnection(id);
    }
  }

  private getOldestInactive(): string | null {
    let oldestId: string | null = null;
    let oldestTime = Infinity;
    for (const [id, conn] of Array.from(this.connections.entries())) {
      if (conn.lastActivity < oldestTime) {
        oldestTime = conn.lastActivity;
        oldestId = id;
      }
    }
    return oldestId;
  }
}

export const sseConnectionManager = new SSEConnectionManager();

export function createSSEConnection(req: Request, res: Response, label?: string): SSEConnection {
  const id = `sse_${++connectionIdCounter}_${Date.now()}`;
  const userKey = req.ip || "unknown";

  let connected = true;
  const closeCallbacks: Array<() => void> = [];

  const closeFn = () => {
    if (!connected) return;
    connected = false;
    clearInterval(keepAlive);
    sseConnectionManager.unregister(id);
    res.end();
  };

  if (!sseConnectionManager.register(id, label, closeFn, userKey)) {
    logger.warn(`SSE connection limit reached, rejecting: ${label} (user: ${userKey})`);
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Too many active streaming connections" }));
    return {
      id,
      send() {},
      sendData() {},
      sendError() {},
      close() {},
      onClose() {},
      isConnected() { return false; },
    };
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  logger.debug(`SSE connection established: ${label} (id: ${id})`);

  const keepAlive = setInterval(() => {
    if (connected) {
      try {
        res.write(": heartbeat\n\n");
      } catch (e) {
        logger.warn(`SSE heartbeat failed: ${label} (id: ${id})`);
        connected = false;
        clearInterval(keepAlive);
      }
    }
  }, TIMING.KEEPALIVE_INTERVAL_MS);

  const handleClose = () => {
    if (!connected) return;
    logger.debug(`SSE connection closed: ${label} (id: ${id})`);
    connected = false;
    clearInterval(keepAlive);
    sseConnectionManager.unregister(id);
    closeCallbacks.forEach((cb) => cb());
  };

  req.on("close", handleClose);
  res.on("close", handleClose);

  return {
    id,
    send(event: string, data: unknown) {
      if (!connected) return;
      sseConnectionManager.recordActivity(id);
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    sendData(data: unknown) {
      if (!connected) return;
      sseConnectionManager.recordActivity(id);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    },
    sendError(message: string, code?: string) {
      if (!connected) return;
      sseConnectionManager.recordActivity(id);
      res.write(`event: error\ndata: ${JSON.stringify({ message, code })}\n\n`);
    },
    close() {
      closeFn();
    },
    onClose(callback: () => void) {
      closeCallbacks.push(callback);
    },
    isConnected() {
      return connected;
    },
  };
}
