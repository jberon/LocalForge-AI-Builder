import { useEffect } from "react";

export interface GlobalShortcutHandlers {
  onOpenSettings?: () => void;
  onToggleSidebar?: () => void;
  onFocusComposer?: () => void;
  onNavigateProjectPrev?: () => void;
  onNavigateProjectNext?: () => void;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const editable = isEditable(e.target);

      if (e.key === ",") {
        if (handlers.onOpenSettings) {
          e.preventDefault();
          handlers.onOpenSettings();
        }
        return;
      }

      if (e.key === "b" || e.key === "B") {
        if (editable) return;
        if (handlers.onToggleSidebar) {
          e.preventDefault();
          e.stopPropagation();
          handlers.onToggleSidebar();
        }
        return;
      }

      if (e.key === "/" && !e.shiftKey) {
        if (handlers.onFocusComposer) {
          e.preventDefault();
          e.stopPropagation();
          handlers.onFocusComposer();
        }
        return;
      }

      if (e.key === "ArrowUp") {
        if (editable) return;
        if (handlers.onNavigateProjectPrev) {
          e.preventDefault();
          handlers.onNavigateProjectPrev();
        }
        return;
      }
      if (e.key === "ArrowDown") {
        if (editable) return;
        if (handlers.onNavigateProjectNext) {
          e.preventDefault();
          handlers.onNavigateProjectNext();
        }
        return;
      }
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [
    handlers.onOpenSettings,
    handlers.onToggleSidebar,
    handlers.onFocusComposer,
    handlers.onNavigateProjectPrev,
    handlers.onNavigateProjectNext,
  ]);
}
