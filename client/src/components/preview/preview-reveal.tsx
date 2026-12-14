import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { springs } from "@/lib/motion";
import { playChime } from "@/lib/sound";

interface PreviewRevealProps {
  isGenerating: boolean;
  children: ReactNode;
}

export function PreviewReveal({ isGenerating, children }: PreviewRevealProps) {
  const [glow, setGlow] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const wasGenerating = useRef(isGenerating);

  useEffect(() => {
    if (wasGenerating.current && !isGenerating) {
      setRevealKey((k) => k + 1);
      setGlow(true);
      playChime();
      const t = setTimeout(() => setGlow(false), 900);
      wasGenerating.current = isGenerating;
      return () => clearTimeout(t);
    }
    wasGenerating.current = isGenerating;
  }, [isGenerating]);

  return (
    <div className="relative h-full w-full">
      <AnimatePresence>
        {isGenerating && (
          <motion.div
            key="skeleton"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.28 } }}
            className="absolute inset-0 z-10 pointer-events-none bg-background/60 backdrop-blur-sm"
            aria-hidden="true"
            data-testid="preview-skeleton"
          >
            <div className="h-full w-full flex flex-col gap-3 p-6">
              <div className="h-6 w-32 rounded-md bg-muted animate-pulse" />
              <div className="flex-1 rounded-2xl bg-muted/60 animate-pulse" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        key={revealKey}
        initial={revealKey === 0 ? false : { opacity: 0.4, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1, transition: springs.gentle }}
        className="h-full w-full flex flex-col"
        style={{
          boxShadow: glow
            ? "0 0 0 1px hsl(var(--primary) / 0.25), 0 12px 40px -8px hsl(var(--primary) / 0.35)"
            : "none",
          transition: "box-shadow 700ms cubic-bezier(0.22, 1, 0.36, 1)",
          borderRadius: glow ? "1rem" : undefined,
        }}
        data-testid="preview-reveal"
      >
        {children}
      </motion.div>
    </div>
  );
}
