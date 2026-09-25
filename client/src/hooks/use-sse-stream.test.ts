import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSSEStream } from "./use-sse-stream";

const originalFetch = globalThis.fetch;
const encoder = new TextEncoder();

function response(chunks: Uint8Array[], status = 200, contentType = "text/event-stream") {
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  }), { status, headers: { "content-type": contentType } });
}

function setup(config: Partial<Parameters<typeof useSSEStream>[0]> = {}) {
  const onEvent = vi.fn();
  const onError = vi.fn();
  const onComplete = vi.fn();
  const hook = renderHook(() => useSSEStream({ onEvent, onError, onComplete, ...config }));
  return { ...hook, onEvent, onError, onComplete };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});

describe("useSSEStream", () => {
  it("decodes split UTF-8 and CRLF frames with multiline data, comments, and colon-less data", async () => {
    const text = ': keepalive\r\ndata: {"type":"chunk",\r\ndata: "content":"雪"}\r\n\r\ndata:{"type":"done"}\n\n';
    const bytes = encoder.encode(text);
    const split = bytes.indexOf(0xe9); // middle of the multibyte snow character
    globalThis.fetch = vi.fn().mockResolvedValue(response([
      bytes.slice(0, split + 1), bytes.slice(split + 1, split + 2),
      bytes.slice(split + 2, bytes.length - 1), bytes.slice(-1),
    ]));
    const { result, onEvent, onError, onComplete } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(onEvent.mock.calls.map(([e]) => e)).toEqual([
      { type: "chunk", content: "雪" }, { type: "done" },
    ]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.isStreaming).toBe(false);
  });

  it("reports malformed JSON rather than silently discarding it and does not replay", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(response([encoder.encode('data: nope\n\ndata: {"type":"done"}\n\n')]));
    const { result, onError, onComplete } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Malformed SSE JSON event" }));
    expect(onComplete).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("finishes only once for terminal events, surfaces server error events, and ignores trailing data", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(response([encoder.encode(
      'data: {"type":"error","message":"failed"}\n\ndata: {"type":"done"}\n\n',
    )]));
    const { result, onEvent, onError, onComplete } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "failed" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("does not dispatch an unterminated frame and completes on clean EOF", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(response([encoder.encode('data: {"type":"chunk"}\n')]));
    const { result, onEvent, onComplete } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(onEvent).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("bounds GET retries and resets streaming state on failure", async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("network failed"));
    const { result, onError } = setup({ maxReconnectAttempts: 2, reconnectDelay: 10 });
    let pending!: Promise<void>;
    act(() => { pending = result.current.startStream("/events"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30); await pending; });
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(result.current.reconnectCount).toBe(2);
    expect(result.current.isStreaming).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("never replays a POST or a partially delivered GET", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("network failed"));
    globalThis.fetch = fetchMock;
    const post = setup();
    await act(async () => { await post.result.current.startStream("/generate", { method: "POST", body: "{}" }); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(post.onError).toHaveBeenCalledTimes(1);
    post.unmount();

    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    fetchMock.mockResolvedValueOnce(new Response(new ReadableStream({
      start(controller) {
        streamController = controller;
        controller.enqueue(encoder.encode('data: {"type":"chunk"}\n\n'));
      },
    }), { headers: { "content-type": "text/event-stream" } }));
    const get = setup({ onEvent: () => streamController.error(new TypeError("network lost")) });
    await act(async () => { await get.result.current.startStream("/events"); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(get.onError).toHaveBeenCalledTimes(1);
  });

  it("ignores late fetch results after cancellation and supersession", async () => {
    let resolveFirst!: (value: Response) => void;
    globalThis.fetch = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(response([encoder.encode('data: {"type":"done"}\n\n')]));
    const { result, onEvent, onComplete, onError } = setup();
    let first!: Promise<void>;
    act(() => { first = result.current.startStream("/old"); });
    await act(async () => { await result.current.startStream("/new"); });
    await act(async () => { resolveFirst(response([encoder.encode('data: {"type":"chunk"}\n\n')])); await first; });
    expect(onEvent.mock.calls.map(([e]) => e.type)).toEqual(["done"]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.isStreaming).toBe(false);
  });

  it("aborts a pending retry on cancel without a late error", async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("network failed"));
    const { result, onError, onComplete } = setup({ reconnectDelay: 100 });
    let pending!: Promise<void>;
    act(() => { pending = result.current.startStream("/events"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    act(() => { result.current.cancelStream(); });
    await act(async () => { await pending; });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(result.current.reconnectCount).toBe(0);
    expect(onError).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("does not retry HTTP failures even if the response mentions a network error", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: "network unavailable upstream" }),
      { status: 503, headers: { "content-type": "application/json" } },
    ));
    const { result, onError } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "network unavailable upstream" }));
  });

  it("rejects an SSE-formatted HTTP error without dispatching its done event", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(response(
      [encoder.encode('data: {"type":"done"}\n\n')], 503,
    ));
    const { result, onEvent, onError, onComplete } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Server error: 503" }));
  });

  it.each(["done", "error"])("cancels the live response body after a %s event", async type => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const releaseLock = vi.fn();
    const read = vi.fn()
      .mockResolvedValueOnce({ done: false, value: encoder.encode(
        `data: {"type":"${type}","message":"failed"}\n\n`,
      ) })
      .mockImplementation(() => new Promise(() => {}));
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => ({ read, cancel, releaseLock }) },
    } as unknown as Response);
    const { result, onComplete, onError } = setup();
    await act(async () => { await result.current.startStream("/events"); });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(type === "error" ? 1 : 0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(releaseLock).toHaveBeenCalledTimes(1);
  });

  it("silences late responses after unmount", async () => {
    let resolveFetch!: (response: Response) => void;
    globalThis.fetch = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { resolveFetch = resolve; }));
    const { result, unmount, onEvent, onError, onComplete } = setup();
    let pending!: Promise<void>;
    act(() => { pending = result.current.startStream("/events"); });
    unmount();
    await act(async () => {
      resolveFetch(response([encoder.encode('data: {"type":"done"}\n\n')]));
      await pending;
    });
    expect(onEvent).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("ignores buffered events delivered after a read was cancelled", async () => {
    let resolveRead!: (value: ReadableStreamReadResult<Uint8Array>) => void;
    const cancel = vi.fn().mockResolvedValue(undefined);
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => ({
        read: () => new Promise<ReadableStreamReadResult<Uint8Array>>(resolve => { resolveRead = resolve; }),
        cancel,
        releaseLock: vi.fn(),
      }) },
    } as unknown as Response);
    const { result, onEvent, onError, onComplete } = setup();
    let pending!: Promise<void>;
    act(() => { pending = result.current.startStream("/events"); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    act(() => { result.current.cancelStream(); });
    await act(async () => {
      resolveRead({ done: false, value: encoder.encode('data: {"type":"done"}\n\n') });
      await pending;
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});