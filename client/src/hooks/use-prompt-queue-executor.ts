import { useEffect, useRef } from "react";
import { usePromptQueue } from "@/contexts/prompt-queue-context";

const STALL_TIMEOUT_MS = 30000;
const START_DELAY_MS = 500;

interface UsePromptQueueExecutorOptions {
  isGenerating: boolean;
  isPlanning?: boolean;
  handleIntelligentGenerate: (content: string) => void;
  lastGenerationError?: string | null;
}

export function usePromptQueueExecutor({
  isGenerating,
  isPlanning = false,
  handleIntelligentGenerate,
  lastGenerationError,
}: UsePromptQueueExecutorOptions) {
  const queue = usePromptQueue();
  const wasBusyRef = useRef(false);
  const executingIdRef = useRef<string | null>(null);
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queueRef = useRef(queue);
  const generateRef = useRef(handleIntelligentGenerate);
  const lastErrorRef = useRef(lastGenerationError);
  const isBusyRef = useRef(false);

  queueRef.current = queue;
  generateRef.current = handleIntelligentGenerate;
  lastErrorRef.current = lastGenerationError;

  const isBusy = isGenerating || isPlanning;
  isBusyRef.current = isBusy;

  const nextPendingId = queue.nextPending?.id ?? null;
  const paused = queue.paused;

  useEffect(() => {
    if (isBusy) {
      wasBusyRef.current = true;
      if (stallTimerRef.current) {
        clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      if (startTimerRef.current) {
        clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }
      return;
    }

    if (wasBusyRef.current) {
      wasBusyRef.current = false;

      if (executingIdRef.current) {
        const err = lastErrorRef.current;
        if (err) {
          queueRef.current.setStatus(executingIdRef.current, "failed", err);
        } else {
          queueRef.current.setStatus(executingIdRef.current, "completed");
        }
        executingIdRef.current = null;
      }
    }

    if (paused || !nextPendingId) {
      return;
    }

    if (startTimerRef.current) {
      return;
    }

    startTimerRef.current = setTimeout(() => {
      startTimerRef.current = null;
      const currentQueue = queueRef.current;
      const next = currentQueue.nextPending;
      if (!next || currentQueue.paused || isBusyRef.current) return;

      executingIdRef.current = next.id;
      currentQueue.setStatus(next.id, "executing");

      if (next.buildMode) {
        localStorage.setItem("localforge-build-mode", next.buildMode);
      }

      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      stallTimerRef.current = setTimeout(() => {
        stallTimerRef.current = null;
        if (executingIdRef.current === next.id && !isBusyRef.current) {
          queueRef.current.setStatus(next.id, "failed", "Generation did not start — item timed out");
          executingIdRef.current = null;
        }
      }, STALL_TIMEOUT_MS);

      generateRef.current(next.prompt);
    }, START_DELAY_MS);
  }, [isBusy, paused, nextPendingId]);

  useEffect(() => {
    return () => {
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
    };
  }, []);
}
