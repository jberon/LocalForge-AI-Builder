// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePlanBuild } from "./use-plan-build";

describe("usePlanBuild", () => {
  it("returns initial state", () => {
    const { result } = renderHook(() => usePlanBuild());
    expect(result.current.agentMode).toBe("build");
    expect(result.current.planTasks).toEqual([]);
    expect(result.current.planSummary).toBe("");
    expect(result.current.planArchitecture).toBe("");
    expect(result.current.currentPlanTaskIndex).toBe(-1);
    expect(result.current.isPlanning).toBe(false);
    expect(result.current.isBuilding).toBe(false);
    expect(result.current.isApproving).toBe(false);
    expect(result.current.streamingPlan).toBe("");
    expect(result.current.detectedIntent).toBeNull();
    expect(result.current.autoRouting).toBe(true);
    expect(result.current.orchestratorPhase).toBeNull();
    expect(result.current.orchestratorThinking).toBeNull();
    expect(result.current.orchestratorTasks).toEqual({ tasks: [], completedCount: 0, totalCount: 0 });
  });

  it("can set agentMode", () => {
    const { result } = renderHook(() => usePlanBuild());
    act(() => result.current.setAgentMode("build"));
    expect(result.current.agentMode).toBe("build");
  });

  it("can set isPlanning", () => {
    const { result } = renderHook(() => usePlanBuild());
    act(() => result.current.setIsPlanning(true));
    expect(result.current.isPlanning).toBe(true);
  });

  it("can set planTasks", () => {
    const { result } = renderHook(() => usePlanBuild());
    const tasks = [{ id: "1", title: "Task 1", selected: true }];
    act(() => result.current.setPlanTasks(tasks as any));
    expect(result.current.planTasks).toEqual(tasks);
  });

  it("can set autoRouting", () => {
    const { result } = renderHook(() => usePlanBuild());
    act(() => result.current.setAutoRouting(false));
    expect(result.current.autoRouting).toBe(false);
  });

  it("can set orchestratorPhase", () => {
    const { result } = renderHook(() => usePlanBuild());
    act(() => result.current.setOrchestratorPhase("planning"));
    expect(result.current.orchestratorPhase).toBe("planning");
  });

  it("can set detectedIntent", () => {
    const { result } = renderHook(() => usePlanBuild());
    act(() => result.current.setDetectedIntent("build"));
    expect(result.current.detectedIntent).toBe("build");
  });
});
