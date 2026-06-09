// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/lib/errors", () => ({
  getErrorMessage: vi.fn((e: unknown) => e instanceof Error ? e.message : String(e)),
}));

import { useAutoHeal } from "./use-auto-heal";

describe("useAutoHeal", () => {
  it("returns initial state", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "", enabled: false })
    );
    expect(result.current.isHealing).toBe(false);
    expect(result.current.healCount).toBe(0);
    expect(result.current.lastHealedAt).toBeNull();
    expect(result.current.lastErrors).toEqual([]);
    expect(result.current.status).toBe("");
    expect(result.current.qualityScore).toBeNull();
    expect(result.current.canHeal).toBe(false);
  });

  it("canHeal is true when enabled", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "code", enabled: true, projectId: "p1" })
    );
    expect(result.current.canHeal).toBe(true);
  });

  it("reportError does nothing when disabled", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "code", enabled: false })
    );
    act(() => {
      result.current.reportError({ message: "error" });
    });
    expect(result.current.isHealing).toBe(false);
  });

  it("resetHealCount resets state", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "code", enabled: true, projectId: "p1" })
    );
    act(() => {
      result.current.resetHealCount();
    });
    expect(result.current.healCount).toBe(0);
    expect(result.current.isHealing).toBe(false);
    expect(result.current.status).toBe("");
  });

  it("cancelHeal sets status to Cancelled", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "code", enabled: true, projectId: "p1" })
    );
    act(() => {
      result.current.cancelHeal();
    });
    expect(result.current.status).toBe("Cancelled");
    expect(result.current.isHealing).toBe(false);
  });

  it("exports reportError, resetHealCount, cancelHeal functions", () => {
    const { result } = renderHook(() =>
      useAutoHeal({ code: "", enabled: false })
    );
    expect(typeof result.current.reportError).toBe("function");
    expect(typeof result.current.resetHealCount).toBe("function");
    expect(typeof result.current.cancelHeal).toBe("function");
  });
});
