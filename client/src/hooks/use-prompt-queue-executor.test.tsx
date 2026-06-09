import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { PromptQueueProvider, usePromptQueue } from "@/contexts/prompt-queue-context";
import { usePromptQueueExecutor } from "./use-prompt-queue-executor";

const START_DELAY_MS = 500;
const STALL_TIMEOUT_MS = 30000;

function setup(initialProps: { isGenerating: boolean; isPlanning?: boolean; lastGenerationError?: string | null }) {
  const generate = vi.fn();
  const view = renderHook(
    (props: { isGenerating: boolean; isPlanning?: boolean; lastGenerationError?: string | null }) => {
      const queue = usePromptQueue();
      usePromptQueueExecutor({
        isGenerating: props.isGenerating,
        isPlanning: props.isPlanning,
        handleIntelligentGenerate: generate,
        lastGenerationError: props.lastGenerationError ?? null,
      });
      return queue;
    },
    { wrapper: PromptQueueProvider, initialProps }
  );
  return { ...view, generate };
}

describe("usePromptQueueExecutor", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("auto-submits the next pending prompt after the start delay", () => {
    const { result, generate } = setup({ isGenerating: false });

    act(() => result.current.enqueue("first"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith("first");
    expect(result.current.items[0].status).toBe("executing");
  });

  it("does not submit while busy generating", () => {
    const { result, generate } = setup({ isGenerating: true });

    act(() => result.current.enqueue("first"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.current.items[0].status).toBe("pending");
  });

  it("does not submit while planning", () => {
    const { result, generate } = setup({ isGenerating: false, isPlanning: true });

    act(() => result.current.enqueue("first"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    expect(generate).not.toHaveBeenCalled();
  });

  it("does not submit while paused", () => {
    const { result, generate } = setup({ isGenerating: false });

    act(() => {
      result.current.pause();
      result.current.enqueue("first");
    });
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    expect(generate).not.toHaveBeenCalled();
  });

  it("marks an item completed after a generation cycle and advances to the next", () => {
    const { result, rerender, generate } = setup({ isGenerating: false });

    act(() => {
      result.current.enqueue("first");
      result.current.enqueue("second");
    });
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });
    expect(generate).toHaveBeenLastCalledWith("first");

    act(() => rerender({ isGenerating: true }));
    act(() => rerender({ isGenerating: false }));

    const first = result.current.items[0];
    expect(first.status).toBe("completed");

    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });
    expect(generate).toHaveBeenLastCalledWith("second");
    expect(result.current.items[1].status).toBe("executing");
  });

  it("marks an item failed when the generation cycle reports an error", () => {
    const { result, rerender } = setup({ isGenerating: false });

    act(() => result.current.enqueue("first"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    act(() => rerender({ isGenerating: true, lastGenerationError: null }));
    act(() => rerender({ isGenerating: false, lastGenerationError: "model crashed" }));

    const first = result.current.items[0];
    expect(first.status).toBe("failed");
    expect(first.error).toBe("model crashed");
  });

  it("applies the per-item build mode override to localStorage before generating", () => {
    const { result, generate } = setup({ isGenerating: false });

    act(() => result.current.enqueue("first", "deep-build"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });

    expect(generate).toHaveBeenCalledWith("first");
    expect(localStorage.getItem("localforge-build-mode")).toBe("deep-build");
  });

  it("fails an item that never starts generating after the stall timeout", () => {
    const { result } = setup({ isGenerating: false });

    act(() => result.current.enqueue("first"));
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS);
    });
    expect(result.current.items[0].status).toBe("executing");

    act(() => {
      vi.advanceTimersByTime(STALL_TIMEOUT_MS);
    });
    expect(result.current.items[0].status).toBe("failed");
    expect(result.current.items[0].error).toContain("timed out");
  });

  it("clears pending timers on unmount without submitting", () => {
    const { result, unmount, generate } = setup({ isGenerating: false });

    act(() => result.current.enqueue("first"));
    unmount();
    act(() => {
      vi.advanceTimersByTime(START_DELAY_MS + STALL_TIMEOUT_MS);
    });

    expect(generate).not.toHaveBeenCalled();
  });
});
