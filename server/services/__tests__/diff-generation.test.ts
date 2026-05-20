import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), unregister: vi.fn() },
}));

import { diffGenerationService } from "../diff-generation.service";
import type { ChangeScope } from "../change-scope-analyzer.service";

const SAMPLE_CODE = `import React, { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);
  console.log('Form submitted');
  return <div>{count}</div>;
}

export default App;
`;

describe("DiffGenerationService", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("analyzeShouldUseDiff", () => {
    it("rejects when existing code is too small", () => {
      const r = diffGenerationService.analyzeShouldUseDiff("change color", "x");
      expect(r.shouldUseDiff).toBe(false);
      expect(r.estimatedChangePortion).toBe(1.0);
    });

    it("rejects when prompt indicates full redesign", () => {
      const r = diffGenerationService.analyzeShouldUseDiff(
        "redesign the entire app from scratch",
        SAMPLE_CODE + "x".repeat(300),
      );
      expect(r.shouldUseDiff).toBe(false);
      expect(r.reason).toMatch(/redesign|rewrite|scratch/i);
    });

    it("rejects when no refinement keyword is present", () => {
      const r = diffGenerationService.analyzeShouldUseDiff(
        "wow this is neat",
        SAMPLE_CODE + "x".repeat(300),
      );
      expect(r.shouldUseDiff).toBe(false);
    });

    it("accepts a clear refinement request", () => {
      const r = diffGenerationService.analyzeShouldUseDiff(
        "change the button color to blue",
        SAMPLE_CODE + "x".repeat(300),
      );
      expect(r.shouldUseDiff).toBe(true);
      expect(r.estimatedChangePortion).toBeLessThan(0.6);
    });
  });

  describe("getDiffPrompt", () => {
    it("includes user request and existing code", () => {
      const p = diffGenerationService.getDiffPrompt("add loading state", "const x = 1;");
      expect(p).toContain("add loading state");
      expect(p).toContain("const x = 1;");
      expect(p).toMatch(/JSON/);
    });
  });

  describe("parseDiffs", () => {
    it("returns null for empty input", () => {
      expect(diffGenerationService.parseDiffs("")).toBeNull();
    });

    it("parses a fenced JSON array", () => {
      const out = "```json\n" + JSON.stringify([{
        type: "replace",
        location: "in App",
        originalCode: "console.log('Form submitted');",
        newCode: "setIsLoading(true);",
        explanation: "swap log for state",
      }]) + "\n```";
      const diffs = diffGenerationService.parseDiffs(out);
      expect(diffs).toHaveLength(1);
      expect(diffs![0].type).toBe("replace");
    });

    it("wraps a single object diff in an array", () => {
      const single = JSON.stringify({
        type: "add",
        location: "after imports",
        anchorCode: "import React",
        insertPosition: "after",
        newCode: "import { useEffect } from 'react';",
        explanation: "needed",
      });
      const diffs = diffGenerationService.parseDiffs(single);
      expect(diffs).toHaveLength(1);
      expect(diffs![0].type).toBe("add");
    });

    it("skips diffs missing required fields", () => {
      const out = JSON.stringify([
        { type: "replace", explanation: "no original/newCode/location" },
        {
          type: "replace",
          location: "ok",
          originalCode: "a",
          newCode: "b",
          explanation: "good",
        },
      ]);
      const diffs = diffGenerationService.parseDiffs(out);
      expect(diffs).toHaveLength(1);
      expect(diffs![0].newCode).toBe("b");
    });

    it("returns null for malformed JSON", () => {
      expect(diffGenerationService.parseDiffs("{not json")).toBeNull();
    });
  });

  describe("findCodeLocation", () => {
    it("finds exact substring", () => {
      const i = diffGenerationService.findCodeLocation(SAMPLE_CODE, "useState(0)");
      expect(i).toBeGreaterThan(-1);
    });

    it("returns -1 for non-existent text", () => {
      expect(diffGenerationService.findCodeLocation(SAMPLE_CODE, "nothing-matches-here-zzz")).toBe(-1);
    });
  });

  describe("applyDiffs", () => {
    it("applies a replace diff", () => {
      const result = diffGenerationService.applyDiffs(SAMPLE_CODE, [{
        type: "replace",
        location: "in App",
        originalCode: "console.log('Form submitted');",
        newCode: "console.log('submitted!');",
        explanation: "rename log",
      }]);
      expect(result.appliedSuccessfully).toBe(true);
      expect(result.resultCode).toContain("submitted!");
      expect(result.resultCode).not.toContain("Form submitted");
    });

    it("applies an add diff with after anchor", () => {
      const result = diffGenerationService.applyDiffs(SAMPLE_CODE, [{
        type: "add",
        location: "after useState",
        anchorCode: "const [count, setCount] = useState(0);",
        insertPosition: "after",
        newCode: "  const [name, setName] = useState('');",
        explanation: "add name state",
      }]);
      expect(result.appliedSuccessfully).toBe(true);
      expect(result.resultCode).toContain("setName");
    });

    it("applies a remove diff", () => {
      const result = diffGenerationService.applyDiffs(SAMPLE_CODE, [{
        type: "remove",
        location: "in App",
        originalCode: "console.log('Form submitted');",
        newCode: "",
        explanation: "drop log",
      }]);
      expect(result.appliedSuccessfully).toBe(true);
      expect(result.resultCode).not.toContain("Form submitted");
    });

    it("records warning when target not found", () => {
      const result = diffGenerationService.applyDiffs(SAMPLE_CODE, [{
        type: "replace",
        location: "nowhere",
        originalCode: "this string definitely does not exist xyz",
        newCode: "anything",
        explanation: "no-op",
      }]);
      expect(result.warnings.length).toBeGreaterThan(0);
    });
  });

  describe("buildTargetedPatchPrompt", () => {
    it("includes file path and sections", () => {
      const scope: ChangeScope = {
        strategy: "targeted-patch",
        reason: "test",
        estimatedChangeRatio: 0.1,
        affectedFiles: [{
          path: "App.tsx",
          fullContent: SAMPLE_CODE,
          affectedSections: [{ name: "App", type: "component", startLine: 2, endLine: 6, code: "function App() {}" }],
          contextSections: [],
        }],
      };
      const prompt = diffGenerationService.buildTargetedPatchPrompt("change", scope);
      expect(prompt).toContain("App.tsx");
      expect(prompt).toContain("function App()");
      expect(prompt).toContain("SECTIONS TO MODIFY");
    });
  });

  describe("computeLineDiff", () => {
    it("flags unchanged, added, and removed lines", () => {
      const a = "line1\nline2\nline3";
      const b = "line1\nline2-modified\nline3\nline4";
      const out = diffGenerationService.computeLineDiff(a, b);
      const types = out.map(o => o.type);
      expect(types).toContain("unchanged");
      expect(types).toContain("added");
      expect(types).toContain("removed");
    });

    it("handles identical input", () => {
      const out = diffGenerationService.computeLineDiff("a\nb", "a\nb");
      expect(out.every(o => o.type === "unchanged")).toBe(true);
    });
  });

  describe("applyTargetedPatch", () => {
    const makeScope = (files: Array<{ path: string; content: string }>): ChangeScope => ({
      strategy: "targeted-patch",
      reason: "test",
      estimatedChangeRatio: 0.1,
      affectedFiles: files.map(f => ({
        path: f.path,
        fullContent: f.content,
        affectedSections: [],
        contextSections: [],
      })),
    });

    it("returns null when no diffs are parseable", () => {
      const scope = makeScope([{ path: "App.tsx", content: SAMPLE_CODE }]);
      expect(diffGenerationService.applyTargetedPatch(scope, "garbage")).toBeNull();
    });

    it("applies a single-file patch when scope has one file", () => {
      const scope = makeScope([{ path: "App.tsx", content: SAMPLE_CODE }]);
      const llmOut = JSON.stringify([{
        type: "replace",
        location: "in App",
        originalCode: "console.log('Form submitted');",
        newCode: "console.log('ok');",
        explanation: "rename",
      }]);
      const result = diffGenerationService.applyTargetedPatch(scope, llmOut);
      expect(result).not.toBeNull();
      expect(result!.fileChanges).toHaveLength(1);
      expect(result!.fileChanges[0].patchedCode).toContain("'ok'");
      expect(result!.appliedDiffs).toBe(1);
    });

    it("routes diffs by filePath in multi-file scope", () => {
      const fileA = "function a() { return 'A-original'; }";
      const fileB = "function b() { return 'B-original'; }";
      const scope = makeScope([
        { path: "a.ts", content: fileA },
        { path: "b.ts", content: fileB },
      ]);
      const llmOut = JSON.stringify([
        {
          type: "replace",
          filePath: "a.ts",
          location: "in a",
          originalCode: "'A-original'",
          newCode: "'A-new'",
          explanation: "rename a",
        },
        {
          type: "replace",
          filePath: "b.ts",
          location: "in b",
          originalCode: "'B-original'",
          newCode: "'B-new'",
          explanation: "rename b",
        },
      ]);
      const result = diffGenerationService.applyTargetedPatch(scope, llmOut);
      expect(result).not.toBeNull();
      expect(result!.fileChanges).toHaveLength(2);
      const aChange = result!.fileChanges.find(f => f.path === "a.ts");
      const bChange = result!.fileChanges.find(f => f.path === "b.ts");
      expect(aChange!.patchedCode).toContain("'A-new'");
      expect(bChange!.patchedCode).toContain("'B-new'");
    });

    it("returns null when no files were modified", () => {
      const scope = makeScope([{ path: "App.tsx", content: SAMPLE_CODE }]);
      const llmOut = JSON.stringify([{
        type: "replace",
        location: "nowhere",
        originalCode: "not-in-the-source-zzz",
        newCode: "anything",
        explanation: "noop",
      }]);
      const result = diffGenerationService.applyTargetedPatch(scope, llmOut);
      expect(result).toBeNull();
    });
  });

  describe("generateDiff", () => {
    it("returns null when LLM output has no parseable diffs", () => {
      expect(diffGenerationService.generateDiff("p", "code", "no json here")).toBeNull();
    });

    it("applies diffs end-to-end", () => {
      const out = JSON.stringify([{
        type: "replace",
        location: "in App",
        originalCode: "console.log('Form submitted');",
        newCode: "console.log('done');",
        explanation: "rename",
      }]);
      const r = diffGenerationService.generateDiff("rename log", SAMPLE_CODE, out);
      expect(r).not.toBeNull();
      expect(r!.resultCode).toContain("done");
    });
  });
});
