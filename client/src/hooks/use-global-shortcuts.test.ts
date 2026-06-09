// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useGlobalShortcuts, type GlobalShortcutHandlers } from "./use-global-shortcuts";

function fireKey(
  key: string,
  opts: { meta?: boolean; ctrl?: boolean; shift?: boolean; target?: EventTarget | null } = {},
) {
  const event = new KeyboardEvent("keydown", {
    key,
    metaKey: opts.meta ?? true,
    ctrlKey: opts.ctrl ?? false,
    shiftKey: opts.shift ?? false,
    bubbles: true,
    cancelable: true,
  });
  if (opts.target) {
    Object.defineProperty(event, "target", { value: opts.target, enumerable: true });
    opts.target.dispatchEvent(event);
  } else {
    document.dispatchEvent(event);
  }
  return event;
}

describe("useGlobalShortcuts", () => {
  let handlers: Required<GlobalShortcutHandlers>;

  beforeEach(() => {
    handlers = {
      onOpenSettings: vi.fn(),
      onToggleSidebar: vi.fn(),
      onFocusComposer: vi.fn(),
      onNavigateProjectPrev: vi.fn(),
      onNavigateProjectNext: vi.fn(),
    };
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("ignores key events without a modifier", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    fireKey(",", { meta: false, ctrl: false });
    expect(handlers.onOpenSettings).not.toHaveBeenCalled();
  });

  it("opens settings on ⌘,", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    const e = fireKey(",");
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it("focuses composer on ⌘/", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    const e = fireKey("/");
    expect(handlers.onFocusComposer).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it("does not focus composer on ⌘? (shift+/)", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    fireKey("/", { shift: true });
    expect(handlers.onFocusComposer).not.toHaveBeenCalled();
  });

  it("toggles sidebar on ⌘B", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    fireKey("b");
    expect(handlers.onToggleSidebar).toHaveBeenCalledTimes(1);
    fireKey("B");
    expect(handlers.onToggleSidebar).toHaveBeenCalledTimes(2);
  });

  it("stops propagation on ⌘B so it doesn't double-fire with the shadcn sidebar listener", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    const e = fireKey("b");
    expect(e.defaultPrevented).toBe(true);
    // jsdom doesn't expose a public flag for stopPropagation, but if the
    // handler did not stop it, a window-level listener would also fire.
    const windowListener = vi.fn();
    window.addEventListener("keydown", windowListener);
    fireKey("b");
    window.removeEventListener("keydown", windowListener);
    expect(windowListener).not.toHaveBeenCalled();
  });

  it("cycles recent projects on ⌘↑ and ⌘↓", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    fireKey("ArrowUp");
    expect(handlers.onNavigateProjectPrev).toHaveBeenCalledTimes(1);
    fireKey("ArrowDown");
    expect(handlers.onNavigateProjectNext).toHaveBeenCalledTimes(1);
  });

  it("ignores ⌘B / ⌘↑ / ⌘↓ while typing in an editable field", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    const input = document.createElement("input");
    document.body.appendChild(input);
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);

    fireKey("b", { target: input });
    fireKey("ArrowUp", { target: textarea });
    fireKey("ArrowDown", { target: input });

    expect(handlers.onToggleSidebar).not.toHaveBeenCalled();
    expect(handlers.onNavigateProjectPrev).not.toHaveBeenCalled();
    expect(handlers.onNavigateProjectNext).not.toHaveBeenCalled();
  });

  it("still allows ⌘/ to focus composer even from an input (so users can re-focus)", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireKey("/", { target: input });
    expect(handlers.onFocusComposer).toHaveBeenCalledTimes(1);
  });

  it("works with Ctrl as modifier (non-mac)", () => {
    renderHook(() => useGlobalShortcuts(handlers));
    fireKey(",", { meta: false, ctrl: true });
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("does nothing when a handler is not provided", () => {
    renderHook(() => useGlobalShortcuts({}));
    expect(() => fireKey(",")).not.toThrow();
    expect(() => fireKey("/")).not.toThrow();
    expect(() => fireKey("b")).not.toThrow();
    expect(() => fireKey("ArrowUp")).not.toThrow();
  });

  it("removes its listener on unmount", () => {
    const { unmount } = renderHook(() => useGlobalShortcuts(handlers));
    unmount();
    fireKey(",");
    fireKey("/");
    fireKey("b");
    expect(handlers.onOpenSettings).not.toHaveBeenCalled();
    expect(handlers.onFocusComposer).not.toHaveBeenCalled();
    expect(handlers.onToggleSidebar).not.toHaveBeenCalled();
  });
});
