import { describe, expect, it } from "vitest";
import { blockedRuntimeAdapter, preflightExecutionBoundary, staticChecks } from "./scoped-verification.service";

describe("scoped candidate verification safety boundary", () => {
  it("reports all execution-dependent checks blocked, never passed by a host fallback", async () => {
    const result = await blockedRuntimeAdapter.verify([{ path: "src/App.jsx", content: "throw Error('never execute')" }], new AbortController().signal);
    expect(result.checks.filter(c => c.id.startsWith("runtime:")).map(c => c.id)).toEqual([
      "runtime:starter-contract", "runtime:persistence", "runtime:interaction", "runtime:responsive",
    ]);
    expect(result.checks.every(c => c.status === "blocked")).toBe(true);
    expect(preflightExecutionBoundary()).toMatchObject({ available: false });
    expect(result.checks.find(c => c.id === "runtime:interaction")?.message).toContain("not run");
  });

  it("checks syntax and semantic types with fixed in-memory compiler options", async () => {
    const good = await staticChecks([{ path: "src/App.ts", content: "export const value: number = 2;" }]);
    expect(good.find(c => c.id === "semantic-types")?.status).toBe("passed");
    expect(good.find(c => c.id === "linked-compile")?.status).toBe("passed");
    const missing = await staticChecks([{ path: "src/App.ts", content: 'import "./Missing"; export const value = 2;' }]);
    expect(missing.find(c => c.id === "linked-compile")?.status).toBe("failed");
    const bad = await staticChecks([{ path: "src/App.ts", content: "export const value: number = 'wrong';" }]);
    expect(bad.find(c => c.id === "semantic-types")?.status).toBe("failed");
    const syntax = await staticChecks([{ path: "src/App.ts", content: "export const =" }]);
    expect(syntax.some(c => c.kind === "compilation" && c.status === "failed")).toBe(true);
    const escape = await staticChecks([{ path: "src/App.ts", content: '/// <reference path="../../../server/storage.ts" />\nexport const value = 2;' }]);
    expect(escape.find(c => c.id === "semantic-types")?.status).toBe("failed");
  });

  it("rejects duplicate, escaping and oversized files before compilation", async () => {
    await expect(staticChecks([{ path: "../private.ts", content: "x" }])).rejects.toThrow("unsafe");
    await expect(staticChecks(Array.from({ length: 101 }, (_, i) => ({ path: `src/${i}.ts`, content: "" })))).rejects.toThrow("budget");
  });
});