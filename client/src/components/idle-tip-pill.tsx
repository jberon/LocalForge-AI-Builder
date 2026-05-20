import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { springs } from "@/lib/motion";

const DISMISS_KEY = "localforge-tip-pill-dismissed";
const IDLE_MS = 5000;

interface IdleTipPillProps {
  message?: string;
  shortcut?: string;
}

export function IdleTipPill({ message = "Tip:", shortcut = "⌘/" }: IdleTipPillProps) {
  const [show, setShow] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(DISMISS_KEY) === "true";
  });

  useEffect(() => {
    if (dismissed) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reset = () => {
      if (show) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setShow(true), IDLE_MS);
    };
    reset();
    const events = ["keydown", "mousemove", "mousedown", "touchstart", "scroll"] as const;
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [dismissed, show]);

  useEffect(() => {
    if (!show) return;
    const onAny = () => handleDismiss();
    window.addEventListener("keydown", onAny, { once: true });
    return () => window.removeEventListener("keydown", onAny);
  }, [show]);

  const handleDismiss = () => {
    setShow(false);
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "true");
    } catch {}
  };

  return (
    <AnimatePresence>
      {show && !dismissed && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: springs.gentle }}
          exit={{ opacity: 0, y: 4, transition: { duration: 0.18 } }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-card/95 backdrop-blur-lg border rounded-full px-3.5 py-1.5 shadow-md"
          role="status"
          aria-live="polite"
          data-testid="idle-tip-pill"
        >
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs text-muted-foreground">
            {message}{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-muted text-[11px] font-mono">{shortcut}</kbd>{" "}
            to focus
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="ml-1 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Dismiss tip"
            data-testid="button-dismiss-tip"
          >
            <X className="h-3 w-3" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
