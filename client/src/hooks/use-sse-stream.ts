import { useRef, useCallback, useEffect, useState } from "react";

interface SSEStreamOptions {
  onEvent: (event: { type: string; [key: string]: any }) => void;
  onError?: (error: Error) => void;
  onComplete?: () => void;
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
}

interface SSEStreamReturn {
  startStream: (url: string, options?: RequestInit) => Promise<void>;
  cancelStream: () => void;
  isStreaming: boolean;
  reconnectCount: number;
}

type StreamEvent = { type: string; [key: string]: any };

class HTTPStreamError extends Error {}

// SSE frames are delimited by a blank line, not by a network chunk or a data line.
// Keeping the parser per request also prevents unfinished frames leaking into a retry.
function createFrameParser(onData: (data: string) => void) {
  let buffer = "";
  let dataLines: string[] = [];

  const line = (value: string) => {
    if (!value) {
      if (dataLines.length) onData(dataLines.join("\n"));
      dataLines = [];
      return;
    }
    if (value.startsWith(":")) return;
    const colon = value.indexOf(":");
    const field = colon < 0 ? value : value.slice(0, colon);
    if (field !== "data") return;
    let content = colon < 0 ? "" : value.slice(colon + 1);
    if (content.startsWith(" ")) content = content.slice(1);
    dataLines.push(content);
  };

  return (text: string, end = false) => {
    buffer += text;
    // A trailing CR could be followed by LF in the next chunk.
    const expression = /\r\n|\r|\n/g;
    let match: RegExpExecArray | null;
    let start = 0;
    while ((match = expression.exec(buffer))) {
      if (match[0] === "\r" && expression.lastIndex === buffer.length && !end) break;
      line(buffer.slice(start, match.index));
      start = expression.lastIndex;
    }
    buffer = buffer.slice(start);
    // An unterminated frame is not dispatched at EOF per SSE framing rules.
  };
}

export function useSSEStream({
  onEvent,
  onError,
  onComplete,
  maxReconnectAttempts = 3,
  reconnectDelay = 1000,
}: SSEStreamOptions): SSEStreamReturn {
  const callbacks = useRef({ onEvent, onError, onComplete });
  callbacks.current = { onEvent, onError, onComplete };
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);

  const cancelStream = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (mountedRef.current) {
      setIsStreaming(false);
      setReconnectCount(0);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const startStream = useCallback(
    async (url: string, options?: RequestInit) => {
      cancelStream();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      if (mountedRef.current) {
        setIsStreaming(true);
        setReconnectCount(0);
      }

      const active = () => !controller.signal.aborted && abortControllerRef.current === controller && mountedRef.current;
      let attempts = 0;
      let receivedEvent = false;
      let completed = false;
      const retryLimit = Number.isFinite(maxReconnectAttempts)
        ? Math.max(0, Math.min(10, Math.floor(maxReconnectAttempts)))
        : 3;
      // A POST or a stream that has already yielded events may have committed side effects.
      // Replaying either can duplicate generated content or server writes.
      const safeToReplay = !options?.method || /^(GET|HEAD)$/i.test(options.method);
      const finish = () => {
        if (!active() || completed) return;
        completed = true;
        callbacks.current.onComplete?.();
      };

      try {
        while (active()) {
          try {
            const response = await fetch(url, { ...options, signal: controller.signal });
            if (!active()) break;
            if (!response.ok) {
              let message = `Server error: ${response.status}`;
              try {
                const contentType = response.headers.get("content-type") || "";
                if (contentType.includes("application/json")) {
                  const errorData = await response.json();
                  message = errorData.error || errorData.message || message;
                } else if (!contentType.includes("text/event-stream")) {
                  const text = await response.text();
                  if (!/^\s*<(?:!doctype|html)/i.test(text)) message = text.slice(0, 200) || message;
                }
              } catch {
                // Retain the HTTP status if the error response cannot be read.
              }
              throw new HTTPStreamError(message);
            }
            if (!response.body) throw new Error("No response body");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            const parse = createFrameParser(raw => {
              if (!active() || completed || !raw.trim()) return;
              let data: StreamEvent;
              try {
                data = JSON.parse(raw);
              } catch {
                throw new Error("Malformed SSE JSON event");
              }
              if (!data || typeof data !== "object" || typeof data.type !== "string") {
                throw new Error("Invalid SSE event payload");
              }
              receivedEvent = true;
              callbacks.current.onEvent(data);
              if (!active()) return;
              if (data.type === "done" || data.type === "complete") finish();
              else if (data.type === "error") {
                callbacks.current.onError?.(new Error(data.error || data.message || "Stream error"));
                finish();
              }
            });
            let reachedEOF = false;
            try {
              while (active() && !completed) {
                const { done, value } = await reader.read();
                if (!active()) break;
                if (done) {
                  reachedEOF = true;
                  parse(decoder.decode(), true);
                  finish();
                  break;
                }
                parse(decoder.decode(value, { stream: true }));
              }
            } finally {
              if (!reachedEOF) await reader.cancel().catch(() => {});
              reader.releaseLock();
            }
            break;
          } catch (error) {
            if (!active() || completed) break;
            const err = error instanceof Error ? error : new Error(String(error));
            const retryable = !(err instanceof HTTPStreamError) && (err instanceof TypeError || /network|connection|timeout/i.test(err.message))
              && safeToReplay && !receivedEvent && attempts < retryLimit;
            if (!retryable) {
              callbacks.current.onError?.(err);
              break;
            }
            attempts++;
            setReconnectCount(attempts);
            const delay = Math.min(30000, Math.max(0, reconnectDelay) * Math.pow(2, attempts - 1));
            await new Promise<void>(resolve => {
              const timer = setTimeout(done, delay);
              function done() {
                clearTimeout(timer);
                controller.signal.removeEventListener("abort", done);
                resolve();
              }
              controller.signal.addEventListener("abort", done, { once: true });
              if (controller.signal.aborted) done();
            });
          }
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          if (mountedRef.current) setIsStreaming(false);
        }
      }
    },
    [cancelStream, maxReconnectAttempts, reconnectDelay]
  );

  return { startStream, cancelStream, isStreaming, reconnectCount };
}