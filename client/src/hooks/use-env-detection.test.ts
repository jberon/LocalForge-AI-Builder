// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/lib/queryClient", () => ({
  apiRequest: vi.fn(),
}));

import { useEnvDetection } from "./use-env-detection";
import { apiRequest } from "@/lib/queryClient";

const mockApiRequest = vi.mocked(apiRequest);

describe("useEnvDetection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns initial state", () => {
    const { result } = renderHook(() => useEnvDetection("proj-1"));
    expect(result.current.result).toBeNull();
    expect(result.current.isDetecting).toBe(false);
    expect(result.current.hasEnvVars).toBe(false);
  });

  it("detect does nothing when no projectId", async () => {
    const { result } = renderHook(() => useEnvDetection(null));
    await act(async () => {
      await result.current.detect("some code here that is long enough");
    });
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it("detect does nothing when code is too short", async () => {
    const { result } = renderHook(() => useEnvDetection("proj-1"));
    await act(async () => {
      await result.current.detect("short");
    });
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it("detects env variables from code", async () => {
    const envData = {
      variables: [{ name: "API_KEY", category: "api_key", description: "test", required: true, example: "xxx" }],
      hasSecrets: true,
      setupInstructions: "set API_KEY",
    };
    mockApiRequest.mockResolvedValue(new Response(JSON.stringify(envData)));

    const { result } = renderHook(() => useEnvDetection("proj-1"));
    await act(async () => {
      await result.current.detect("a".repeat(60));
    });
    expect(result.current.hasEnvVars).toBe(true);
    expect(result.current.result?.variables).toHaveLength(1);
  });

  it("dismiss hides result", async () => {
    const envData = {
      variables: [{ name: "KEY", category: "api_key", description: "t", required: true, example: "x" }],
      hasSecrets: false,
      setupInstructions: "",
    };
    mockApiRequest.mockResolvedValue(new Response(JSON.stringify(envData)));

    const { result } = renderHook(() => useEnvDetection("proj-1"));
    await act(async () => {
      await result.current.detect("a".repeat(60));
    });
    expect(result.current.hasEnvVars).toBe(true);

    act(() => result.current.dismiss());
    expect(result.current.result).toBeNull();
    expect(result.current.hasEnvVars).toBe(false);
  });

  it("handles API errors gracefully", async () => {
    mockApiRequest.mockRejectedValue(new Error("fail"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { result } = renderHook(() => useEnvDetection("proj-1"));
    await act(async () => {
      await result.current.detect("a".repeat(60));
    });
    expect(result.current.isDetecting).toBe(false);
    spy.mockRestore();
  });
});
