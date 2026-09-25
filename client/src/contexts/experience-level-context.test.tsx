import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ExperienceLevelProvider, useExperienceLevel } from "./experience-level-context";

function TestConsumer() {
  const { level, setLevel, isFeatureVisible } = useExperienceLevel();
  return (
    <div>
      <span data-testid="level">{level}</span>
      <button data-testid="set-intermediate" onClick={() => setLevel("intermediate")}>Set Intermediate</button>
      <button data-testid="set-advanced" onClick={() => setLevel("advanced")}>Set Advanced</button>
      <span data-testid="prompt-input-visible">{String(isFeatureVisible("prompt-input"))}</span>
      <span data-testid="plan-build-visible">{String(isFeatureVisible("plan-build-mode"))}</span>
      <span data-testid="intelligence-visible">{String(isFeatureVisible("intelligence-dashboard"))}</span>
      <span data-testid="unknown-visible">{String(isFeatureVisible("unknown-feature"))}</span>
    </div>
  );
}

describe("ExperienceLevelContext", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("provides default beginner level", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    expect(screen.getByTestId("level").textContent).toBe("beginner");
  });

  it("renders children", () => {
    render(
      <ExperienceLevelProvider>
        <div data-testid="child">Hello</div>
      </ExperienceLevelProvider>
    );
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("updates level when setLevel is called", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    act(() => {
      screen.getByTestId("set-intermediate").click();
    });
    expect(screen.getByTestId("level").textContent).toBe("intermediate");
  });

  it("persists level to localStorage", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    act(() => {
      screen.getByTestId("set-advanced").click();
    });
    expect(localStorage.getItem("localforge-experience-level")).toBe("advanced");
  });

  it("restores level from localStorage", () => {
    localStorage.setItem("localforge-experience-level", "advanced");
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    expect(screen.getByTestId("level").textContent).toBe("advanced");
  });

  it("shows beginner features at beginner level", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    expect(screen.getByTestId("prompt-input-visible").textContent).toBe("true");
    expect(screen.getByTestId("plan-build-visible").textContent).toBe("true");
    expect(screen.getByTestId("intelligence-visible").textContent).toBe("false");
  });

  it("shows intermediate features at intermediate level", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    act(() => {
      screen.getByTestId("set-intermediate").click();
    });
    expect(screen.getByTestId("prompt-input-visible").textContent).toBe("true");
    expect(screen.getByTestId("plan-build-visible").textContent).toBe("true");
    expect(screen.getByTestId("intelligence-visible").textContent).toBe("false");
  });

  it("shows all features at advanced level", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    act(() => {
      screen.getByTestId("set-advanced").click();
    });
    expect(screen.getByTestId("prompt-input-visible").textContent).toBe("true");
    expect(screen.getByTestId("plan-build-visible").textContent).toBe("true");
    expect(screen.getByTestId("intelligence-visible").textContent).toBe("true");
  });

  it("shows unknown features at all levels", () => {
    render(
      <ExperienceLevelProvider>
        <TestConsumer />
      </ExperienceLevelProvider>
    );
    expect(screen.getByTestId("unknown-visible").textContent).toBe("true");
  });

  it("throws when useExperienceLevel is used outside provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<TestConsumer />)).toThrow(
      "useExperienceLevel must be used within an ExperienceLevelProvider"
    );
    spy.mockRestore();
  });
});
