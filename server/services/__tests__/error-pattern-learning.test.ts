import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), unregister: vi.fn() },
}));

import { errorPatternLearningService } from "../error-pattern-learning.service";

describe("ErrorPatternLearningService", () => {
  beforeEach(() => {
    errorPatternLearningService.clearPatterns();
  });

  describe("recordError", () => {
    it("creates a new pattern on first occurrence", () => {
      errorPatternLearningService.recordError("model-a", "missing-key", "missing key prop");
      const profile = errorPatternLearningService.getModelProfile("model-a");
      expect(profile).not.toBeNull();
      expect(profile!.totalErrors).toBe(1);
      expect(profile!.topPatterns).toHaveLength(1);
      expect(profile!.topPatterns[0].occurrences).toBe(1);
      expect(profile!.topPatterns[0].severity).toBe("major");
    });

    it("increments occurrences for repeated errors", () => {
      for (let i = 0; i < 3; i++) {
        errorPatternLearningService.recordError("model-a", "missing-key", "missing key prop");
      }
      const profile = errorPatternLearningService.getModelProfile("model-a")!;
      expect(profile.topPatterns[0].occurrences).toBe(3);
      expect(profile.totalErrors).toBe(3);
    });

    it("tracks distinct error types separately", () => {
      errorPatternLearningService.recordError("model-a", "missing-key", "k");
      errorPatternLearningService.recordError("model-a", "infinite-loop", "loop");
      const profile = errorPatternLearningService.getModelProfile("model-a")!;
      expect(profile.topPatterns).toHaveLength(2);
    });
  });

  describe("recordSuccess", () => {
    it("increments totalGenerations without errors", () => {
      errorPatternLearningService.recordSuccess("model-a");
      errorPatternLearningService.recordSuccess("model-a");
      const profile = errorPatternLearningService.getModelProfile("model-a")!;
      expect(profile.totalGenerations).toBe(2);
      expect(profile.totalErrors).toBe(0);
      expect(profile.errorRate).toBe(0);
    });

    it("computes correct error rate with mixed outcomes", () => {
      errorPatternLearningService.recordSuccess("model-a");
      errorPatternLearningService.recordError("model-a", "missing-key", "k");
      const profile = errorPatternLearningService.getModelProfile("model-a")!;
      expect(profile.totalGenerations).toBe(2);
      expect(profile.totalErrors).toBe(1);
      expect(profile.errorRate).toBe(0.5);
    });
  });

  describe("getModelProfile", () => {
    it("returns null for unknown model", () => {
      expect(errorPatternLearningService.getModelProfile("unknown")).toBeNull();
    });

    it("sorts patterns by occurrence descending", () => {
      errorPatternLearningService.recordError("m", "missing-key", "k");
      for (let i = 0; i < 5; i++) {
        errorPatternLearningService.recordError("m", "infinite-loop", "l");
      }
      const profile = errorPatternLearningService.getModelProfile("m")!;
      expect(profile.topPatterns[0].errorType).toBe("infinite-loop");
    });
  });

  describe("getPromptInjection", () => {
    it("returns null when no patterns qualify", () => {
      errorPatternLearningService.recordError("m", "missing-key", "k");
      const result = errorPatternLearningService.getPromptInjection("m", 5);
      expect(result.promptInjection).toBeNull();
      expect(result.patternsApplied).toBe(0);
    });

    it("returns injection for qualifying patterns", () => {
      for (let i = 0; i < 3; i++) {
        errorPatternLearningService.recordError("m", "missing-key", "k");
      }
      const result = errorPatternLearningService.getPromptInjection("m", 2);
      expect(result.promptInjection).toContain("MODEL-SPECIFIC WARNINGS");
      expect(result.promptInjection).toContain("key");
      expect(result.patternsApplied).toBe(1);
    });

    it("returns null injection when no profile exists", () => {
      const r = errorPatternLearningService.getPromptInjection("nobody");
      expect(r.promptInjection).toBeNull();
      expect(r.modelProfile).toBeNull();
    });
  });

  describe("augmentSystemPrompt", () => {
    it("returns base unchanged when no patterns", () => {
      const base = "base prompt";
      expect(errorPatternLearningService.augmentSystemPrompt(base, "m")).toBe(base);
    });

    it("appends warnings when patterns qualify", () => {
      for (let i = 0; i < 3; i++) {
        errorPatternLearningService.recordError("m", "missing-key", "k");
      }
      const out = errorPatternLearningService.augmentSystemPrompt("base", "m");
      expect(out.startsWith("base")).toBe(true);
      expect(out.length).toBeGreaterThan("base".length);
    });
  });

  describe("getErrorTypeFromMessage", () => {
    const cases: Array<[string, string]> = [
      ["Missing key prop on iterator", "missing-key"],
      ["Maximum update depth exceeded - infinite loop", "infinite-loop"],
      ["Unexpected token < in JSX", "broken-jsx"],
      ["No createRoot render call", "missing-render"],
      ["Stale closure detected", "stale-closure"],
      ["Do not push to state directly", "mutation"],
      ["import statement not allowed", "import-used"],
      ["Output was truncated mid-function", "truncated"],
      ["Bracket mismatch detected", "unbalanced-brackets"],
      ["useState hook called inside if", "wrong-hook-usage"],
      ["something random", "unknown"],
    ];
    for (const [msg, expected] of cases) {
      it(`classifies "${msg.slice(0, 30)}" -> ${expected}`, () => {
        expect(errorPatternLearningService.getErrorTypeFromMessage(msg)).toBe(expected);
      });
    }
  });

  describe("getCorrection", () => {
    it("returns specific correction for known type", () => {
      expect(errorPatternLearningService.getCorrection("missing-key")).toMatch(/key/i);
    });

    it("returns generic fallback for unknown type", () => {
      expect(errorPatternLearningService.getCorrection("nope")).toMatch(/Review/i);
    });
  });

  describe("clearPatterns", () => {
    it("clears only the targeted model", () => {
      errorPatternLearningService.recordError("a", "missing-key", "x");
      errorPatternLearningService.recordError("b", "missing-key", "x");
      errorPatternLearningService.clearPatterns("a");
      expect(errorPatternLearningService.getModelProfile("a")).toBeNull();
      expect(errorPatternLearningService.getModelProfile("b")).not.toBeNull();
    });

    it("clears all when no model specified", () => {
      errorPatternLearningService.recordError("a", "missing-key", "x");
      errorPatternLearningService.recordError("b", "missing-key", "x");
      errorPatternLearningService.clearPatterns();
      expect(errorPatternLearningService.getAllProfiles()).toHaveLength(0);
    });
  });

  describe("getAllProfiles", () => {
    it("returns profiles for all tracked models", () => {
      errorPatternLearningService.recordError("a", "missing-key", "x");
      errorPatternLearningService.recordSuccess("b");
      const profiles = errorPatternLearningService.getAllProfiles();
      const ids = profiles.map(p => p.modelId).sort();
      expect(ids).toEqual(["a", "b"]);
    });
  });
});
