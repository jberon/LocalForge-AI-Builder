// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePreviewTesting } from "./use-preview-testing";

describe("usePreviewTesting", () => {
  it("returns initial state", () => {
    const { result } = renderHook(() => usePreviewTesting({ projectId: "proj-1" }));
    expect(result.current.isRunning).toBe(false);
    expect(result.current.progress).toEqual({ current: 0, total: 0, scenarioName: "" });
    expect(result.current.lastResult).toBeNull();
    expect(typeof result.current.runTests).toBe("function");
    expect(typeof result.current.generateAndRun).toBe("function");
  });

  it("runTests returns null when no iframe", async () => {
    const { result } = renderHook(() => usePreviewTesting({}));
    const res = await result.current.runTests([], null);
    expect(res).toBeNull();
  });

  it("generateAndRun returns null when no projectId", async () => {
    const { result } = renderHook(() => usePreviewTesting({}));
    const res = await result.current.generateAndRun("code", null);
    expect(res).toBeNull();
  });
});
