// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSessionPersistence, clearSession } from "./use-session-persistence";

describe("clearSession", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("removes session from localStorage", () => {
    localStorage.setItem("localforge-session", '{"test": true}');
    clearSession();
    expect(localStorage.getItem("localforge-session")).toBeNull();
  });
});

describe("useSessionPersistence", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns restoredSession as null when no saved session", () => {
    const { result } = renderHook(() =>
      useSessionPersistence({ activeProjectId: null, agentMode: "plan" })
    );
    expect(result.current.restoredSession).toBeNull();
  });

  it("restores saved session", () => {
    const sessionData = {
      activeProjectId: "proj-1",
      agentMode: "build",
      timestamp: Date.now(),
    };
    localStorage.setItem("localforge-session", JSON.stringify(sessionData));

    const { result } = renderHook(() =>
      useSessionPersistence({ activeProjectId: null, agentMode: "plan" })
    );
    expect(result.current.restoredSession).toEqual(sessionData);
  });

  it("ignores expired sessions", () => {
    const sessionData = {
      activeProjectId: "proj-1",
      agentMode: "build",
      timestamp: Date.now() - 25 * 60 * 60 * 1000,
    };
    localStorage.setItem("localforge-session", JSON.stringify(sessionData));

    const { result } = renderHook(() =>
      useSessionPersistence({ activeProjectId: null, agentMode: "plan" })
    );
    expect(result.current.restoredSession).toBeNull();
  });

  it("provides clearSession function", () => {
    const { result } = renderHook(() =>
      useSessionPersistence({ activeProjectId: null, agentMode: "plan" })
    );
    expect(typeof result.current.clearSession).toBe("function");
  });

  it("ignores invalid JSON in localStorage", () => {
    localStorage.setItem("localforge-session", "not-json");
    const { result } = renderHook(() =>
      useSessionPersistence({ activeProjectId: null, agentMode: "plan" })
    );
    expect(result.current.restoredSession).toBeNull();
  });
});
