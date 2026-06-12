import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from "react";

export type ExperienceLevel = "beginner" | "intermediate" | "advanced";

const STORAGE_KEY = "localforge-experience-level";

const FEATURE_LEVELS: Record<string, ExperienceLevel> = {
  "prompt-input": "beginner",
  "template-gallery": "beginner",
  "basic-settings": "beginner",
  "preview-panel": "beginner",
  "project-selector": "beginner",
  "theme-toggle": "beginner",
  "deploy-button": "beginner",

  "plan-build-mode": "beginner",
  "dream-team": "intermediate",
  "file-explorer": "intermediate",
  "version-history": "intermediate",
  "test-mode": "intermediate",
  "database-panel": "intermediate",
  "ai-insights": "intermediate",
  "self-testing": "intermediate",
  "smart-model": "intermediate",
  "agent-mode": "intermediate",

  "component-library": "intermediate",
  "design-system-picker": "intermediate",
  "project-sharing": "intermediate",
  "import-from-url": "advanced",

  "intelligence-dashboard": "advanced",
  "parallel-execution": "advanced",
  "build-progress": "advanced",
  "hooks-config": "advanced",
  "feature-manifest": "advanced",
  "project-dashboard": "advanced",
  "image-import": "advanced",

  "settings-hardware": "intermediate",
  "settings-cloud": "intermediate",
  "settings-models": "intermediate",
  "settings-privacy": "advanced",

  "nav-agents": "intermediate",
  "nav-analytics": "intermediate",

  "speculative-decoding": "advanced",
  "quantization-detection": "advanced",
  "cross-project-knowledge": "advanced",
  "error-learning": "advanced",
  "context-budget": "advanced",
  "circuit-breaker": "advanced",
};

const LEVEL_RANK: Record<ExperienceLevel, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

interface ExperienceLevelContextValue {
  level: ExperienceLevel;
  setLevel: (level: ExperienceLevel) => void;
  isFeatureVisible: (feature: string) => boolean;
}

const ExperienceLevelContext = createContext<ExperienceLevelContextValue | null>(null);

function getStoredLevel(): ExperienceLevel {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "beginner" || stored === "intermediate" || stored === "advanced") {
      return stored;
    }
  } catch (err) {
    console.warn("[experience-level] Failed to read level from localStorage", err);
  }
  return "beginner";
}

export function ExperienceLevelProvider({ children }: { children: ReactNode }) {
  const [level, setLevelRaw] = useState<ExperienceLevel>(getStoredLevel);

  const setLevel = useCallback((newLevel: ExperienceLevel) => {
    setLevelRaw(newLevel);
    try {
      localStorage.setItem(STORAGE_KEY, newLevel);
    } catch (err) {
      console.warn("[experience-level] Failed to save level to localStorage", err);
    }
  }, []);

  const isFeatureVisible = useCallback((feature: string) => {
    const requiredLevel = FEATURE_LEVELS[feature];
    if (!requiredLevel) return true;
    return LEVEL_RANK[level] >= LEVEL_RANK[requiredLevel];
  }, [level]);

  const value = useMemo<ExperienceLevelContextValue>(() => ({
    level,
    setLevel,
    isFeatureVisible,
  }), [level, setLevel, isFeatureVisible]);

  return (
    <ExperienceLevelContext.Provider value={value}>
      {children}
    </ExperienceLevelContext.Provider>
  );
}

export function useExperienceLevel(): ExperienceLevelContextValue {
  const context = useContext(ExperienceLevelContext);
  if (!context) {
    throw new Error("useExperienceLevel must be used within an ExperienceLevelProvider");
  }
  return context;
}
