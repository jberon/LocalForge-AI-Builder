import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, act, renderHook } from "@testing-library/react";
import {
  PromptQueueProvider,
  usePromptQueue,
  usePromptQueueSafe,
} from "./prompt-queue-context";

const STORAGE_KEY = "localforge-prompt-queue";

function TestConsumer() {
  const q = usePromptQueue();
  return (
    <div>
      <span data-testid="count">{q.items.length}</span>
      <span data-testid="pending">{q.pendingCount}</span>
      <span data-testid="paused">{String(q.paused)}</span>
      <span data-testid="next">{q.nextPending?.prompt ?? "none"}</span>
      <ul>
        {q.items.map((i) => (
          <li key={i.id} data-testid={`item-${i.prompt}`}>
            {i.prompt}:{i.status}:{i.buildMode ?? "null"}
          </li>
        ))}
      </ul>
      <button data-testid="enqueue-a" onClick={() => q.enqueue("a")}>a</button>
      <button data-testid="enqueue-b" onClick={() => q.enqueue("b", "deep-build")}>b</button>
      <button data-testid="pause" onClick={() => q.pause()}>pause</button>
      <button data-testid="resume" onClick={() => q.resume()}>resume</button>
      <button data-testid="clear" onClick={() => q.clearCompleted()}>clear</button>
    </div>
  );
}

function setupQueue(prompts: { prompt: string; mode?: any }[] = []) {
  const view = renderHook(() => usePromptQueue(), { wrapper: PromptQueueProvider });
  if (prompts.length > 0) {
    act(() => {
      prompts.forEach((p) => view.result.current.enqueue(p.prompt, p.mode ?? null));
    });
  }
  return view;
}

describe("PromptQueueContext", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts empty and not paused", () => {
    render(
      <PromptQueueProvider>
        <TestConsumer />
      </PromptQueueProvider>
    );
    expect(screen.getByTestId("count").textContent).toBe("0");
    expect(screen.getByTestId("pending").textContent).toBe("0");
    expect(screen.getByTestId("paused").textContent).toBe("false");
    expect(screen.getByTestId("next").textContent).toBe("none");
  });

  it("enqueues items with default and override build mode", () => {
    render(
      <PromptQueueProvider>
        <TestConsumer />
      </PromptQueueProvider>
    );
    act(() => screen.getByTestId("enqueue-a").click());
    act(() => screen.getByTestId("enqueue-b").click());
    expect(screen.getByTestId("count").textContent).toBe("2");
    expect(screen.getByTestId("pending").textContent).toBe("2");
    expect(screen.getByTestId("next").textContent).toBe("a");
    expect(screen.getByTestId("item-a").textContent).toBe("a:pending:null");
    expect(screen.getByTestId("item-b").textContent).toBe("b:pending:deep-build");
  });

  it("persists the queue to localStorage", () => {
    render(
      <PromptQueueProvider>
        <TestConsumer />
      </PromptQueueProvider>
    );
    act(() => screen.getByTestId("enqueue-a").click());
    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].prompt).toBe("a");
  });

  it("restores from localStorage and downgrades executing to pending", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        paused: false,
        items: [
          { id: "x1", prompt: "restored", buildMode: null, status: "executing", createdAt: 1 },
        ],
      })
    );
    render(
      <PromptQueueProvider>
        <TestConsumer />
      </PromptQueueProvider>
    );
    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("item-restored").textContent).toBe("restored:pending:null");
  });

  it("removes an item", () => {
    const { result } = setupQueue([{ prompt: "a" }, { prompt: "b" }]);
    const target = result.current.items[0];
    act(() => result.current.remove(target.id));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].prompt).toBe("b");
  });

  it("reorders items", () => {
    const { result } = setupQueue([{ prompt: "a" }, { prompt: "b" }, { prompt: "c" }]);
    act(() => result.current.reorder(0, 2));
    expect(result.current.items.map((i) => i.prompt)).toEqual(["b", "c", "a"]);
  });

  it("edits a pending prompt but not a non-pending one", () => {
    const { result } = setupQueue([{ prompt: "a" }, { prompt: "b" }]);
    const [first, second] = result.current.items;
    act(() => result.current.setStatus(second.id, "executing"));
    act(() => result.current.editPrompt(first.id, "a-edited"));
    act(() => result.current.editPrompt(second.id, "b-edited"));
    expect(result.current.items.find((i) => i.id === first.id)?.prompt).toBe("a-edited");
    expect(result.current.items.find((i) => i.id === second.id)?.prompt).toBe("b");
  });

  it("edits the build mode of a pending item", () => {
    const { result } = setupQueue([{ prompt: "a" }]);
    act(() => result.current.editBuildMode(result.current.items[0].id, "quick-fix"));
    expect(result.current.items[0].buildMode).toBe("quick-fix");
  });

  it("sets status and error", () => {
    const { result } = setupQueue([{ prompt: "a" }]);
    act(() => result.current.setStatus(result.current.items[0].id, "failed", "boom"));
    expect(result.current.items[0].status).toBe("failed");
    expect(result.current.items[0].error).toBe("boom");
  });

  it("pauses and resumes", () => {
    render(
      <PromptQueueProvider>
        <TestConsumer />
      </PromptQueueProvider>
    );
    act(() => screen.getByTestId("pause").click());
    expect(screen.getByTestId("paused").textContent).toBe("true");
    act(() => screen.getByTestId("resume").click());
    expect(screen.getByTestId("paused").textContent).toBe("false");
  });

  it("clears completed and failed items but keeps pending/executing", () => {
    const { result } = setupQueue([{ prompt: "a" }, { prompt: "b" }, { prompt: "c" }, { prompt: "d" }]);
    const [a, b, c] = result.current.items;
    act(() => {
      result.current.setStatus(a.id, "completed");
      result.current.setStatus(b.id, "failed", "err");
      result.current.setStatus(c.id, "executing");
    });
    act(() => result.current.clearCompleted());
    expect(result.current.items.map((i) => i.prompt)).toEqual(["c", "d"]);
  });

  it("pendingCount counts only pending items", () => {
    const { result } = setupQueue([{ prompt: "a" }, { prompt: "b" }]);
    act(() => result.current.setStatus(result.current.items[0].id, "executing"));
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.nextPending?.prompt).toBe("b");
  });

  it("usePromptQueueSafe returns null outside a provider", () => {
    let value: ReturnType<typeof usePromptQueueSafe> = undefined as any;
    function SafeConsumer() {
      value = usePromptQueueSafe();
      return null;
    }
    render(<SafeConsumer />);
    expect(value).toBeNull();
  });

  it("usePromptQueue throws outside a provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<TestConsumer />)).toThrow(
      "usePromptQueue must be used within a PromptQueueProvider"
    );
    spy.mockRestore();
  });
});
