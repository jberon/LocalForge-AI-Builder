import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { IdleTipPill } from "./idle-tip-pill";

const DISMISS_KEY = "localforge-tip-pill-dismissed";

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("IdleTipPill", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("does not show before the idle delay elapses", () => {
    render(<IdleTipPill />);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
    advance(4999);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
  });

  it("appears after 5 seconds of inactivity", () => {
    render(<IdleTipPill />);
    advance(5000);
    expect(screen.getByTestId("idle-tip-pill")).toBeInTheDocument();
  });

  it("resets the idle timer on user activity", () => {
    render(<IdleTipPill />);
    advance(3000);
    act(() => {
      window.dispatchEvent(new MouseEvent("mousemove"));
    });
    advance(3000);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
    advance(2000);
    expect(screen.getByTestId("idle-tip-pill")).toBeInTheDocument();
  });

  it("dismisses on the next keydown after appearing and does not return on remount", () => {
    const { unmount } = render(<IdleTipPill />);
    advance(5000);
    expect(screen.getByTestId("idle-tip-pill")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    });
    expect(window.localStorage.getItem(DISMISS_KEY)).toBe("true");

    unmount();
    render(<IdleTipPill />);
    advance(10000);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
  });

  it("dismisses when the close button is clicked and does not return on remount", () => {
    const { unmount } = render(<IdleTipPill />);
    advance(5000);

    fireEvent.click(screen.getByTestId("button-dismiss-tip"));
    expect(window.localStorage.getItem(DISMISS_KEY)).toBe("true");

    unmount();
    render(<IdleTipPill />);
    advance(10000);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
  });

  it("never appears if previously dismissed (persisted in localStorage)", () => {
    window.localStorage.setItem(DISMISS_KEY, "true");
    render(<IdleTipPill />);
    advance(10000);
    expect(screen.queryByTestId("idle-tip-pill")).toBeNull();
  });

  it("renders the configured shortcut and message", () => {
    render(<IdleTipPill message="Pro tip:" shortcut="⌘K" />);
    advance(5000);
    const pill = screen.getByTestId("idle-tip-pill");
    expect(pill).toHaveTextContent("Pro tip:");
    expect(pill).toHaveTextContent("⌘K");
  });
});
