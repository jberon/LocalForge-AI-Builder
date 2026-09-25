import { describe, it, expect } from "vitest";
import { generationRetryService as service } from "../generation-retry.service";

describe("GenerationRetryService", () => {

  describe("classifyFailure", () => {
    it("returns empty-output for blank code", () => {
      expect(service.classifyFailure("", [])).toBe("empty-output");
    });

    it("returns empty-output for very short code", () => {
      expect(service.classifyFailure("const x = 1;", [])).toBe("empty-output");
    });

    it("returns truncated-output for unclosed markdown fences", () => {
      const code = "```\nfunction App() {\n  return <div>Hello</div>;\n}\n" + "x".repeat(30);
      expect(service.classifyFailure(code, [])).toBe("truncated-output");
    });

    it("returns truncated-output for mismatched braces", () => {
      const code = "function App() {\n  if (true) {\n    if (x) {\n      if (y) {\n        return <div>Hello</div>;\n" + "x".repeat(30);
      expect(service.classifyFailure(code, [])).toBe("truncated-output");
    });

    it("returns syntax-error for syntax validation errors", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, ["Unexpected token at line 5"])).toBe("syntax-error");
    });

    it("returns syntax-error for unterminated string errors", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, ["Unterminated string literal"])).toBe("syntax-error");
    });

    it("returns runtime-crash for TypeError", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, ["TypeError: Cannot read property"])).toBe("runtime-crash");
    });

    it("returns runtime-crash for undefined is not", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, ["undefined is not a function"])).toBe("runtime-crash");
    });

    it("returns quality-too-low for low quality score", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, [], 30)).toBe("quality-too-low");
    });

    it("returns validation-error for other validation errors", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, ["Component does not export default"])).toBe("validation-error");
    });

    it("returns unknown when no issues found", () => {
      const code = "function App() { return <div>Hello</div>; }" + "x".repeat(30);
      expect(service.classifyFailure(code, [])).toBe("unknown");
    });

    it("prioritizes truncated over syntax errors", () => {
      const code = "```\nfunction App() {\n  return <div>test</div>" + "x".repeat(30);
      expect(service.classifyFailure(code, ["Unexpected token"])).toBe("truncated-output");
    });
  });

  describe("selectAdjustment", () => {
    it("first retry lowers temperature for syntax-error", () => {
      const adj = service.selectAdjustment("syntax-error", 1);
      expect(adj.temperatureDelta).toBeLessThan(0);
      expect(adj.addContext).toBe(true);
      expect(adj.switchModelTier).toBe(false);
    });

    it("first retry raises temperature for empty-output", () => {
      const adj = service.selectAdjustment("empty-output", 1);
      expect(adj.temperatureDelta).toBeGreaterThan(0);
    });

    it("second retry suggests model upgrade from fast tier", () => {
      const adj = service.selectAdjustment("syntax-error", 2, "fast");
      expect(adj.switchModelTier).toBe(true);
      expect(adj.targetTier).toBe("balanced");
    });

    it("second retry suggests model upgrade from balanced tier", () => {
      const adj = service.selectAdjustment("syntax-error", 2, "balanced");
      expect(adj.switchModelTier).toBe(true);
      expect(adj.targetTier).toBe("powerful");
    });

    it("second retry does not upgrade from powerful tier", () => {
      const adj = service.selectAdjustment("syntax-error", 2, "powerful");
      expect(adj.switchModelTier).toBe(false);
      expect(adj.targetTier).toBeUndefined();
    });

    it("all adjustments include reasoning", () => {
      const types = ["syntax-error", "truncated-output", "quality-too-low", "runtime-crash", "empty-output", "unknown"] as const;
      for (const t of types) {
        const adj = service.selectAdjustment(t, 1);
        expect(adj.reasoning).toBeTruthy();
        expect(adj.reasoning.length).toBeGreaterThan(10);
      }
    });
  });

  describe("buildRetryContext", () => {
    it("includes error summary for syntax errors", () => {
      const ctx = service.buildRetryContext("syntax-error", ["Missing semicolon"]);
      expect(ctx).toContain("syntax errors");
      expect(ctx).toContain("Missing semicolon");
    });

    it("includes completion guidance for truncated output", () => {
      const ctx = service.buildRetryContext("truncated-output", []);
      expect(ctx).toContain("truncated");
      expect(ctx).toContain("complete code");
    });

    it("includes quality requirements for low quality", () => {
      const ctx = service.buildRetryContext("quality-too-low", []);
      expect(ctx).toContain("quality");
    });

    it("includes runtime error context", () => {
      const ctx = service.buildRetryContext("runtime-crash", ["TypeError: x is not defined"]);
      expect(ctx).toContain("runtime errors");
      expect(ctx).toContain("TypeError");
    });

    it("handles empty-output type", () => {
      const ctx = service.buildRetryContext("empty-output", []);
      expect(ctx).toContain("no output");
    });

    it("limits errors to 5", () => {
      const errors = Array.from({ length: 10 }, (_, i) => `Error ${i}`);
      const ctx = service.buildRetryContext("syntax-error", errors);
      expect(ctx).toContain("Error 0");
      expect(ctx).toContain("Error 4");
      expect(ctx).not.toContain("Error 5");
    });
  });

  describe("clampTemperature", () => {
    it("clamps to minimum 0", () => {
      expect(service.clampTemperature(0.1, -0.5)).toBe(0);
    });

    it("clamps to maximum 1", () => {
      expect(service.clampTemperature(0.9, 0.5)).toBe(1);
    });

    it("applies delta correctly", () => {
      expect(service.clampTemperature(0.7, -0.15)).toBe(0.55);
    });

    it("rounds to 3 decimal places", () => {
      const result = service.clampTemperature(0.333, 0.111);
      expect(result.toString().split(".")[1]?.length || 0).toBeLessThanOrEqual(3);
    });
  });

  describe("formatRetrySummary", () => {
    it("returns no-retry message for zero attempts", () => {
      expect(service.formatRetrySummary({ totalAttempts: 0, succeeded: true, attempts: [] })).toBe("No retries needed");
    });

    it("formats single retry correctly", () => {
      const outcome = {
        totalAttempts: 1,
        succeeded: true,
        attempts: [{
          attempt: 1,
          failureType: "syntax-error" as const,
          adjustment: { reasoning: "Lower temp", temperatureDelta: -0.1, addContext: true, switchModelTier: false },
          originalModel: "model-a",
          usedModel: "model-a",
          originalTemperature: 0.7,
          usedTemperature: 0.6,
          success: true,
          durationMs: 1500,
          errorCount: 1,
        }],
      };
      const summary = service.formatRetrySummary(outcome);
      expect(summary).toContain("Retry 1");
      expect(summary).toContain("syntax-error");
      expect(summary).toContain("succeeded");
      expect(summary).toContain("1500ms");
    });

    it("shows model change when model differs", () => {
      const outcome = {
        totalAttempts: 1,
        succeeded: false,
        attempts: [{
          attempt: 1,
          failureType: "syntax-error" as const,
          adjustment: { reasoning: "Upgrade", temperatureDelta: -0.1, addContext: true, switchModelTier: true },
          originalModel: "model-a",
          usedModel: "model-b",
          originalTemperature: 0.7,
          usedTemperature: 0.6,
          success: false,
          durationMs: 2000,
          errorCount: 2,
        }],
      };
      const summary = service.formatRetrySummary(outcome);
      expect(summary).toContain("model-a -> model-b");
    });
  });

  describe("maxRetries", () => {
    it("is 2", () => {
      expect(service.maxRetries).toBe(2);
    });
  });
});
