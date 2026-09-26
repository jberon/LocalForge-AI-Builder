import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assembleProvenStarter } from "./proven-starters.service";
import { inspectTrustedTree, nativeRuntimeAdapter, trustedBundle, trustedStarterCriteria } from "./scoped-native-adapter.service";
import { staticChecks } from "./scoped-verification.service";

describe("trusted native runner preparation (no generated execution)", () => {
  it("statically checks and compiles a real pinned starter using fixed virtual sources", async () => {
    const starter = assembleProvenStarter("internal-records", randomUUID());
    const results = await staticChecks(starter.files);
    expect(results.every(c => c.status === "passed")).toBe(true);
    const root = await mkdtemp(join(tmpdir(), "scoped-native-test-"));
    try {
      const html = await trustedBundle(starter.files, root);
      expect(await readFile(html, "utf8")).toContain("bundle.js");
      expect((await readFile(join(root, "bundle.js"))).byteLength).toBeGreaterThan(1000);
      const modified = starter.files.map(f => f.path === "package.json"
        ? { ...f, content: f.content.replace('"18.3.1"', '"19.0.0"') } : f);
      await expect(trustedBundle(modified, root)).rejects.toThrow("pinned");
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it("never executes a candidate on hosts without the attested launcher", async () => {
    if (process.platform === "darwin") return; // Native launch is an opt-in machine qualification, not a unit test.
    const result = await nativeRuntimeAdapter.verify(
      [{ path: "src/main.jsx", content: "throw Error('never execute')" }],
      new AbortController().signal);
    expect(result.checks.every(c => c.status === "blocked")).toBe(true);
    expect(result.checks.some(c => c.id === "boundary:child-secret-denial")).toBe(true);
  });
  it("requires an exact supported machine outcome and full CRUD evidence", () => {
    const criteria = [
      { id: "supported", outcome: "Starter CRUD persists after reload", verification: "machine" as const, progress: "pending" as const },
      { id: "unmapped", outcome: "Send invoices to external users", verification: "machine" as const, progress: "pending" as const },
      { id: "manual", outcome: "Human judges layout", verification: "manual" as const, progress: "pending" as const },
    ];
    const result = { starterContract: true, interaction: true, persistence: true };
    expect(trustedStarterCriteria(criteria, result).map(c => [c.id, c.status])).toEqual([
      ["criterion:supported", "passed"], ["criterion:unmapped", "blocked"],
    ]);
    expect(trustedStarterCriteria(criteria, { ...result, interaction: false })[0].status).toBe("blocked");
  });
  it("rejects symlinks in dependencies before copying them into the sandbox", async () => {
    const root = await mkdtemp(join(tmpdir(), "scoped-link-check-"));
    try {
      await writeFile(join(root, "library.js"), "trusted fixture");
      await symlink("library.js", join(root, "link.js"));
      await expect(inspectTrustedTree(root)).rejects.toThrow("symlink");
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});