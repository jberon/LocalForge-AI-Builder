import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, ShieldCheck, Cpu, ArrowRight, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { storage } from "@/lib/storage-service";
import { springs } from "@/lib/motion";

const DISMISSED_KEY = "localforge-welcome-dismissed" as const;

interface Slide {
  icon: typeof Sparkles;
  title: string;
  body: string;
}

const SLIDES: Slide[] = [
  {
    icon: Sparkles,
    title: "Build, in plain words.",
    body: "Describe an app and watch a working version appear. No scaffolding, no boilerplate — just your idea, made real.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default.",
    body: "Your prompts, code, and data stay on your machine. Nothing leaves unless you choose a cloud model.",
  },
  {
    icon: Cpu,
    title: "Local-first, your hardware.",
    body: "Run on a local language model through LM Studio, or plug in a cloud provider when you want. You decide.",
  },
];

interface WelcomeOverlayProps {
  onDismiss?: () => void;
}

export function WelcomeOverlay({ onDismiss }: WelcomeOverlayProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const dismissed = storage.get(DISMISSED_KEY, false) === true;
    if (!dismissed) setOpen(true);
  }, []);

  const close = () => {
    storage.set(DISMISSED_KEY, true);
    setOpen(false);
    onDismiss?.();
  };

  const next = () => {
    if (index < SLIDES.length - 1) setIndex(index + 1);
    else close();
  };

  const back = () => {
    if (index > 0) setIndex(index - 1);
  };

  const isLast = index === SLIDES.length - 1;
  const slide = SLIDES[index];
  const Icon = slide.icon;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-lg p-4"
          data-testid="welcome-overlay"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            transition={springs.gentle}
            className="relative w-full max-w-[480px] bg-card border rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="absolute top-3 right-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={close}
                className="text-xs text-muted-foreground hover:text-foreground"
                data-testid="button-welcome-skip"
              >
                Skip
              </Button>
            </div>

            <div className="px-10 pt-14 pb-8 flex flex-col items-center text-center min-h-[360px]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={springs.gentle}
                  className="flex flex-col items-center"
                >
                  <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/15 to-primary/5 mb-6">
                    <Icon
                      className="h-8 w-8 text-primary"
                      strokeWidth={1.5}
                    />
                  </div>
                  <h2
                    className="text-display text-foreground mb-3"
                    data-testid={`text-welcome-title-${index}`}
                  >
                    {slide.title}
                  </h2>
                  <p className="text-subline max-w-[360px]" data-testid={`text-welcome-body-${index}`}>
                    {slide.body}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="flex items-center justify-between px-6 pb-6">
              <Button
                variant="ghost"
                size="sm"
                onClick={back}
                disabled={index === 0}
                className="gap-1.5 rounded-lg"
                data-testid="button-welcome-back"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>

              <div className="flex items-center gap-1.5" aria-hidden>
                {SLIDES.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      i === index ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/25"
                    }`}
                  />
                ))}
              </div>

              <Button
                size="sm"
                onClick={next}
                className="gap-1.5 rounded-lg"
                data-testid="button-welcome-next"
              >
                {isLast ? "Get started" : "Next"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
