// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { getQueryFn } from "@/lib/queryClient";
import { useLLMConnection, isOwnCloudProviderReady } from "./use-llm-connection";
import { __setPublicDemoStatusForTests } from "./use-public-demo";
import { ConnectionStatusBanner, PUBLIC_DEMO_CONNECT_MESSAGE } from "@/components/connection-status-banner";

const DEMO = { publicDemo: true, blockedFeatures: ["self-edit", "git", "deploy", "local-build", "native-export", "runtime"] as never };

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { queryFn: getQueryFn({ on401: "throw" }), retry: false, refetchInterval: false } } });
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

function mockApi(routes: Record<string, unknown>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = typeof input === "string" ? input : (input as Request).url ?? String(input);
    const key = Object.keys(routes).find(k => url.includes(k));
    return new Response(JSON.stringify(key ? routes[key] : {}), { status: 200 });
  });
}

describe("isOwnCloudProviderReady", () => {
  it("needs an enabled provider with the visitor's own key", () => {
    expect(isOwnCloudProviderReady({ provider: "openai", hasApiKey: true })).toBe(true);
    expect(isOwnCloudProviderReady({ provider: "openai", hasApiKey: false })).toBe(false);
    expect(isOwnCloudProviderReady({ provider: "none", hasApiKey: true })).toBe(false);
    expect(isOwnCloudProviderReady({ provider: "replit", hasApiKey: true })).toBe(false);
    expect(isOwnCloudProviderReady(undefined)).toBe(false);
  });
});

describe("useLLMConnection in the public demo", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => __setPublicDemoStatusForTests(null));

  it("counts the visitor's own cloud key as connected without probing LM Studio", async () => {
    __setPublicDemoStatusForTests(DEMO);
    const fetchSpy = mockApi({
      "/api/llm/test-mode/status": { available: false, active: false, connected: false },
      "/api/llm/cloud-settings": { provider: "groq", model: "llama-3.3-70b", hasApiKey: true },
      "/api/llm/status": { connected: false },
    });
    const { result } = renderHook(() => useLLMConnection({ endpoint: "http://localhost:1234/v1", pollInterval: 60000 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isConnected).toBe(true));
    expect(result.current.connectionState).toBe("connected");
    expect(result.current.activeProvider).toBe("cloud");
    expect(result.current.loadedModel).toBe("llama-3.3-70b");
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes("/api/llm/status"))).toBe(false);
  });

  it("counts the visitor's own public endpoint as connected", async () => {
    __setPublicDemoStatusForTests(DEMO);
    mockApi({
      "/api/llm/test-mode/status": { available: false, active: false, connected: false },
      "/api/llm/cloud-settings": { provider: "none", hasApiKey: false },
      "/api/llm/status": { connected: true, models: ["my-model"] },
    });
    const { result } = renderHook(() => useLLMConnection({ endpoint: "https://my-lmstudio.example.com/v1", pollInterval: 60000 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isConnected).toBe(true));
    expect(result.current.loadedModel).toBe("my-model");
  });

  it("stays disconnected without a key or a public endpoint", async () => {
    __setPublicDemoStatusForTests(DEMO);
    mockApi({
      "/api/llm/test-mode/status": { available: false, active: false, connected: false },
      "/api/llm/cloud-settings": { provider: "none", hasApiKey: false },
      "/api/llm/status": { connected: false, code: "SSRF_BLOCKED" },
    });
    const { result } = renderHook(() => useLLMConnection({ endpoint: "http://localhost:1234/v1", pollInterval: 60000 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isConnected).toBe(false));
  });

  it("never asks a local user's server for visitor cloud settings", async () => {
    __setPublicDemoStatusForTests({ publicDemo: false, blockedFeatures: [] });
    const fetchSpy = mockApi({
      "/api/llm/test-mode/status": { available: false, active: false, connected: false },
      "/api/llm/status": { connected: false },
    });
    const { result } = renderHook(() => useLLMConnection({ endpoint: "http://localhost:1234/v1", pollInterval: 60000 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isConnected).toBe(false));
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes("/api/llm/cloud-settings"))).toBe(false);
  });
});

describe("ConnectionStatusBanner", () => {
  afterEach(() => __setPublicDemoStatusForTests(null));
  const props = { activeProvider: "local" as const, wasReconnected: false, dismissReconnected: () => {}, onRetry: () => {}, testModeActive: false, testModeConnected: false };

  it("shows the public demo message linked to cloud settings", () => {
    __setPublicDemoStatusForTests(DEMO);
    render(<ConnectionStatusBanner connectionState="disconnected" {...props} />);
    const link = screen.getByTestId("link-public-demo-cloud-settings");
    expect(link).toHaveTextContent(PUBLIC_DEMO_CONNECT_MESSAGE);
    expect(link.getAttribute("href")).toBe("/settings?tab=cloud");
    expect(screen.queryByText(/LM Studio is not connected/)).not.toBeInTheDocument();
  });

  it("keeps the LM Studio message locally", () => {
    __setPublicDemoStatusForTests({ publicDemo: false, blockedFeatures: [] });
    render(<ConnectionStatusBanner connectionState="disconnected" {...props} />);
    expect(screen.getByText("LM Studio is not connected. AI features are unavailable.")).toBeInTheDocument();
    expect(screen.queryByTestId("banner-public-demo")).not.toBeInTheDocument();
  });
});
