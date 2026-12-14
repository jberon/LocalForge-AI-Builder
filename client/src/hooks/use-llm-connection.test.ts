// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useLLMConnection } from "./use-llm-connection";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import { createElement, type ReactNode } from "react";
import { __setPublicDemoStatusForTests } from "./use-public-demo";

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: {
        queryFn: getQueryFn({ on401: "throw" }),
        retry: false,
        refetchInterval: false,
        staleTime: 0,
      },
    },
  });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

describe("useLLMConnection", () => {
  beforeEach(() => {
    __setPublicDemoStatusForTests({ publicDemo: false, blockedFeatures: [] });
    vi.restoreAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns initial state", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ active: false }))
    );

    const { result } = renderHook(
      () => useLLMConnection({ endpoint: "http://localhost:1234", pollInterval: 60000 }),
      { wrapper: createWrapper() }
    );
    expect(result.current.isConnected).toBeNull();
    expect(result.current.loadedModel).toBeNull();
    expect(result.current.availableModels).toEqual([]);
  });

  it("checks connection and updates state", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ active: false })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        connected: true,
        models: ["model-a", "model-b"],
      })));

    vi.useRealTimers();
    const { result } = renderHook(
      () => useLLMConnection({ endpoint: "http://localhost:1234", pollInterval: 60000 }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(result.current.isConnected).toBe(true);
    });
    expect(result.current.availableModels).toEqual(["model-a", "model-b"]);
    expect(result.current.loadedModel).toBe("model-a");
  });

  it("sets connected false on fetch error", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network error"));

    vi.useRealTimers();
    const { result } = renderHook(
      () => useLLMConnection({ endpoint: "http://localhost:1234", pollInterval: 60000 }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(result.current.isConnected).toBe(false);
    });
  });

  it("handles test mode active", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ active: true, connected: true, model: "gpt-4o" }))
    );

    vi.useRealTimers();
    const { result } = renderHook(
      () => useLLMConnection({ endpoint: "http://localhost:1234", pollInterval: 60000 }),
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(result.current.testModeActive).toBe(true);
      expect(result.current.testModeConnected).toBe(true);
      expect(result.current.isConnected).toBe(true);
      expect(result.current.loadedModel).toBe("gpt-4o");
    });
  });

  it("exports checkConnection function", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ active: false }))
    );

    const { result } = renderHook(
      () => useLLMConnection({ endpoint: "http://localhost:1234" }),
      { wrapper: createWrapper() }
    );
    expect(typeof result.current.checkConnection).toBe("function");
  });
});
