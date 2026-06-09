import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./logger", () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("./constants", () => ({
  TIMING: {
    KEEPALIVE_INTERVAL_MS: 30000,
  },
}));

import { createSSEConnection, sseConnectionManager, type SSEConnection } from "./sse";

function mockReqRes(ip = "127.0.0.1") {
  const closeCallbacks: Array<() => void> = [];
  const req = {
    ip,
    on: vi.fn((event: string, cb: () => void) => {
      if (event === "close") closeCallbacks.push(cb);
    }),
    _triggerClose: () => closeCallbacks.forEach((cb) => cb()),
  } as any;

  const written: string[] = [];
  const res = {
    writeHead: vi.fn(),
    write: vi.fn((data: string) => written.push(data)),
    end: vi.fn(),
    flushHeaders: vi.fn(),
    on: vi.fn(),
    _written: written,
  } as any;

  return { req, res };
}

describe("SSEConnectionManager", () => {
  beforeEach(() => {
    sseConnectionManager.closeAll();
  });

  it("getStats returns initial empty stats", () => {
    const stats = sseConnectionManager.getStats();
    expect(stats.active).toBe(0);
    expect(stats.max).toBe(100);
  });

  it("register and unregister tracks connections", () => {
    const closeFn = vi.fn();
    const registered = sseConnectionManager.register("test-1", "label", closeFn, "user1");
    expect(registered).toBe(true);
    expect(sseConnectionManager.getStats().active).toBe(1);

    sseConnectionManager.unregister("test-1");
    expect(sseConnectionManager.getStats().active).toBe(0);
  });

  it("enforces per-user limit", () => {
    const closeFn = vi.fn();
    for (let i = 0; i < 10; i++) {
      sseConnectionManager.register(`id-${i}`, "label", closeFn, "sameUser");
    }
    const result = sseConnectionManager.register("id-11", "label", closeFn, "sameUser");
    expect(result).toBe(false);
  });

  it("evicts oldest when max connections reached", () => {
    const closeFns: Array<ReturnType<typeof vi.fn>> = [];
    for (let i = 0; i < 100; i++) {
      const fn = vi.fn();
      closeFns.push(fn);
      sseConnectionManager.register(`id-${i}`, "label", fn, `user-${i}`);
    }
    expect(sseConnectionManager.getStats().active).toBe(100);

    const newClose = vi.fn();
    const result = sseConnectionManager.register("id-new", "new", newClose, "user-new");
    expect(result).toBe(true);
    expect(closeFns[0]).toHaveBeenCalled();
  });

  it("closeAll closes all connections and clears", () => {
    const closeFn1 = vi.fn();
    const closeFn2 = vi.fn();
    sseConnectionManager.register("a", "a", closeFn1, "u1");
    sseConnectionManager.register("b", "b", closeFn2, "u2");
    sseConnectionManager.closeAll();
    expect(closeFn1).toHaveBeenCalled();
    expect(closeFn2).toHaveBeenCalled();
    expect(sseConnectionManager.getStats().active).toBe(0);
  });

  it("recordActivity updates last activity", () => {
    const closeFn = vi.fn();
    sseConnectionManager.register("act-1", "label", closeFn);
    sseConnectionManager.recordActivity("act-1");
  });

  it("recordActivity on nonexistent id does nothing", () => {
    sseConnectionManager.recordActivity("nonexistent");
  });

  it("destroy clears cleanup timer and connections", () => {
    sseConnectionManager.register("d1", "label", vi.fn());
    sseConnectionManager.destroy();
    expect(sseConnectionManager.getStats().active).toBe(0);
  });

  it("register without userKey skips per-user check", () => {
    const result = sseConnectionManager.register("no-user", "label", vi.fn());
    expect(result).toBe(true);
  });

  it("user connection count decrements properly on unregister", () => {
    sseConnectionManager.register("u1-1", "l", vi.fn(), "userX");
    sseConnectionManager.register("u1-2", "l", vi.fn(), "userX");
    expect(sseConnectionManager.getStats().active).toBe(2);
    sseConnectionManager.unregister("u1-1");
    expect(sseConnectionManager.getStats().active).toBe(1);
    sseConnectionManager.unregister("u1-2");
    expect(sseConnectionManager.getStats().active).toBe(0);
  });
});

describe("createSSEConnection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sseConnectionManager.closeAll();
  });

  afterEach(() => {
    vi.useRealTimers();
    sseConnectionManager.closeAll();
  });

  it("creates a connected SSE connection", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res, "test-conn");
    expect(conn.id).toMatch(/^sse_/);
    expect(conn.isConnected()).toBe(true);
    expect(res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({
      "Content-Type": "text/event-stream",
    }));
    expect(res.flushHeaders).toHaveBeenCalled();
  });

  it("send writes event format", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.send("progress", { percent: 50 });
    expect(res.write).toHaveBeenCalledWith(
      `event: progress\ndata: ${JSON.stringify({ percent: 50 })}\n\n`
    );
  });

  it("sendData writes data-only format", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.sendData({ message: "hello" });
    expect(res.write).toHaveBeenCalledWith(
      `data: ${JSON.stringify({ message: "hello" })}\n\n`
    );
  });

  it("sendError writes error event", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.sendError("something broke", "ERR_001");
    expect(res.write).toHaveBeenCalledWith(
      `event: error\ndata: ${JSON.stringify({ message: "something broke", code: "ERR_001" })}\n\n`
    );
  });

  it("sendError without code", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.sendError("no code");
    expect(res.write).toHaveBeenCalledWith(
      expect.stringContaining('"message":"no code"')
    );
  });

  it("close ends the connection", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.close();
    expect(conn.isConnected()).toBe(false);
    expect(res.end).toHaveBeenCalled();
  });

  it("close is idempotent", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.close();
    conn.close();
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it("send does nothing after close", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    conn.close();
    res.write.mockClear();
    conn.send("test", {});
    conn.sendData({});
    conn.sendError("err");
    expect(res.write).not.toHaveBeenCalled();
  });

  it("onClose callbacks fire when request closes", () => {
    const { req, res } = mockReqRes();
    const conn = createSSEConnection(req, res);
    const cb = vi.fn();
    conn.onClose(cb);
    req._triggerClose();
    expect(cb).toHaveBeenCalled();
    expect(conn.isConnected()).toBe(false);
  });

  it("heartbeat is sent periodically", () => {
    const { req, res } = mockReqRes();
    createSSEConnection(req, res);
    res.write.mockClear();
    vi.advanceTimersByTime(30000);
    expect(res.write).toHaveBeenCalledWith(": heartbeat\n\n");
  });

  it("returns non-connected stub when limit exceeded", () => {
    for (let i = 0; i < 10; i++) {
      const { req, res } = mockReqRes("same-ip");
      createSSEConnection(req, res);
    }
    const { req, res } = mockReqRes("same-ip");
    const conn = createSSEConnection(req, res);
    expect(conn.isConnected()).toBe(false);
    expect(res.writeHead).toHaveBeenCalledWith(503, expect.any(Object));

    conn.send("x", {});
    conn.sendData({});
    conn.sendError("e");
    conn.close();
    conn.onClose(() => {});
  });
});
