// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSwipeGesture } from "./use-swipe";

function createTouchEvent(clientX: number, clientY: number) {
  return {
    touches: [{ clientX, clientY }],
    changedTouches: [{ clientX, clientY }],
    target: document.createElement("div"),
  } as unknown as React.TouchEvent;
}

describe("useSwipeGesture", () => {
  it("returns touch event handlers", () => {
    const { result } = renderHook(() => useSwipeGesture({}));
    expect(typeof result.current.onTouchStart).toBe("function");
    expect(typeof result.current.onTouchMove).toBe("function");
    expect(typeof result.current.onTouchEnd).toBe("function");
  });

  it("calls onSwipeLeft on left swipe", () => {
    const onSwipeLeft = vi.fn();
    const { result } = renderHook(() => useSwipeGesture({ onSwipeLeft, threshold: 50 }));

    act(() => {
      result.current.onTouchStart(createTouchEvent(200, 100));
    });
    act(() => {
      result.current.onTouchMove(createTouchEvent(100, 100));
    });
    act(() => {
      result.current.onTouchEnd(createTouchEvent(100, 100));
    });
    expect(onSwipeLeft).toHaveBeenCalled();
  });

  it("calls onSwipeRight on right swipe", () => {
    const onSwipeRight = vi.fn();
    const { result } = renderHook(() => useSwipeGesture({ onSwipeRight, threshold: 50 }));

    act(() => {
      result.current.onTouchStart(createTouchEvent(100, 100));
    });
    act(() => {
      result.current.onTouchMove(createTouchEvent(200, 100));
    });
    act(() => {
      result.current.onTouchEnd(createTouchEvent(200, 100));
    });
    expect(onSwipeRight).toHaveBeenCalled();
  });

  it("does not trigger on small movement", () => {
    const onSwipeLeft = vi.fn();
    const { result } = renderHook(() => useSwipeGesture({ onSwipeLeft, threshold: 80 }));

    act(() => {
      result.current.onTouchStart(createTouchEvent(200, 100));
    });
    act(() => {
      result.current.onTouchMove(createTouchEvent(170, 100));
    });
    act(() => {
      result.current.onTouchEnd(createTouchEvent(170, 100));
    });
    expect(onSwipeLeft).not.toHaveBeenCalled();
  });

  it("ignores swipe on textarea", () => {
    const onSwipeLeft = vi.fn();
    const { result } = renderHook(() => useSwipeGesture({ onSwipeLeft, threshold: 50 }));

    const textarea = document.createElement("textarea");
    const event = {
      touches: [{ clientX: 200, clientY: 100 }],
      changedTouches: [{ clientX: 100, clientY: 100 }],
      target: textarea,
    } as unknown as React.TouchEvent;

    act(() => {
      result.current.onTouchStart(event);
    });
    act(() => {
      result.current.onTouchEnd({
        ...event,
        changedTouches: [{ clientX: 100, clientY: 100 }],
      } as unknown as React.TouchEvent);
    });
    expect(onSwipeLeft).not.toHaveBeenCalled();
  });

  it("ignores vertical swipes", () => {
    const onSwipeLeft = vi.fn();
    const { result } = renderHook(() => useSwipeGesture({ onSwipeLeft, threshold: 50 }));

    act(() => {
      result.current.onTouchStart(createTouchEvent(200, 100));
    });
    act(() => {
      result.current.onTouchMove(createTouchEvent(190, 300));
    });
    act(() => {
      result.current.onTouchEnd(createTouchEvent(100, 300));
    });
    expect(onSwipeLeft).not.toHaveBeenCalled();
  });
});
