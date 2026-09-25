import { describe, it, expect } from "vitest";
import type { Project } from "@shared/schema";
import { briefDigest, initialProductBrief } from "./product-brief.service";
import { applyScopedPatch, checkCandidate, localEndpoint, makeManifest, selectRelevantExcerpt } from "./scoped-build.service";

function project(): Project {
  const brief = initialProductBrief({
    summary: "Records manager",
    assumptions: [],
    steps: [{ id: "s1", title: "Add search", description: "Search saved records", type: "component", status: "pending" }],
  }, "For my staff, save records locally");
  brief.questions = [];
  return {
    id: "123", name: "Records", messages: [], createdAt: 1, updatedAt: 1,
    generatedFiles: [
      { path: "src/App.jsx", content: "import React from 'react';\nconst App = () => <p>Old</p>;" },
      { path: "package.json", content: '{"dependencies":{"react":"18.3.1"}}' },
    ],
    plan: {
      id: "plan-1", summary: "Record search", status: "approved", createdAt: 1,
      approvedBriefVersion: brief.version, approvedBriefDigest: briefDigest(brief), brief,
      steps: [{ id: "s1", title: "Add search", description: "Search saved records", type: "component", status: "pending" }],
      filePlan: [{ path: "src/App.jsx", purpose: "Interface" }],
    },
  };
}

describe("reliable scoped build contracts", () => {
  it("rejects cloud/redirect-prone endpoints and bounds context", () => {
    expect(localEndpoint("http://127.0.0.1:1234/v1")).toBe("http://127.0.0.1:1234/v1");
    expect(localEndpoint("http://localhost:1234")).toBe("http://127.0.0.1:1234/v1");
    for (const url of ["https://127.0.0.1/v1", "https://api.openai.com/v1", "http://192.168.0.2/v1", "http://user:pass@127.0.0.1/v1"])
      expect(() => localEndpoint(url)).toThrow();
    expect(() => makeManifest(project(), { endpoint: "http://127.0.0.1:1234/v1", model: "local", maxContextTokens: 512 })).toThrow();
  });

  it("references exact approval, allowed file, criteria, dependencies and staged copies", () => {
    const p = project();
    const run = makeManifest(p, { endpoint: "http://127.0.0.1:1234/v1", model: "local", maxContextTokens: 8192 });
    expect(run).toMatchObject({ schemaVersion: 1, status: "ready", planId: p.plan!.id,
      briefDigest: p.plan!.approvedBriefDigest, baseDigest: expect.any(String) });
    expect(run.steps[0]).toMatchObject({ allowedFiles: ["src/App.jsx"], requirementIds: ["AC-001"], dependencies: [] });
    run.candidateFiles[0].content = "Changed";
    expect(p.generatedFiles![0].content).toContain("Old");
    p.plan!.approvedBriefDigest = "stale";
    expect(() => makeManifest(p, { endpoint: "http://127.0.0.1:1234/v1", model: "local", maxContextTokens: 8192 })).toThrow();
  });

  it("accepts one exact scoped edit and rejects path escapes, duplicate matches and undeclared imports", () => {
    const files = project().generatedFiles!;
    const old = files[0].content;
    expect(applyScopedPatch("src/App.jsx", "Old", "New", old, files)).toContain("New");
    expect(() => applyScopedPatch("../secret", "Old", "New", old, files)).toThrow();
    expect(() => applyScopedPatch("src/App.jsx", "Old", "New", "unrelated excerpt", files)).toThrow();
    expect(() => checkCandidate("src/App.jsx", "import z from 'unlisted';\nconst App = () => null;", ["src/App.jsx"], files)).toThrow("Undeclared dependency");
    expect(() => checkCandidate("src/App.jsx", "import x from '../private';", ["src/App.jsx"], files)).toThrow();
    expect(() => applyScopedPatch("src/App.jsx", "Old", "New", "Old", [{ path: "src/App.jsx", content: "Old Old" }])).toThrow();
    expect(() => checkCandidate("src/App.jsx", "const app = import('https://evil.example/x');", ["src/App.jsx"], files)).toThrow("External import");
    expect(() => checkCandidate("src/App.jsx", "const app = import('../src/../../secret');", ["src/App.jsx"], files)).toThrow("escapes project root");
    expect(() => checkCandidate("src/App.jsx", "const app = import(variable);", ["src/App.jsx"], files)).toThrow("Computed");
    expect(() => checkCandidate("src/App.jsx", "const app = require(variable);", ["src/App.jsx"], files)).toThrow("Computed");
    expect(() => checkCandidate("src/App.jsx", "const App = () => <p>Old</p>;", ["src/App.jsx"], files)).toThrow("interface changed");
    const exported = [{ path: "src/App.jsx", content: "export const App = () => <p>Old</p>;" }];
    expect(applyScopedPatch("src/App.jsx", "Old", "New", exported[0].content, exported)).toContain("New");
    expect(() => checkCandidate("src/App.jsx", "const App = () => <p>New</p>;", ["src/App.jsx"], exported)).toThrow("interface changed");
  });

  it("selects relevant source explicitly and rejects ambiguous mappings or oversized Unicode contracts", () => {
    const long = `const unrelated = "${"x".repeat(9000)}";\nfunction searchRecords() { return 1; }`;
    expect(selectRelevantExcerpt(long, "search records", 500)).toContain("searchRecords");
    expect(() => selectRelevantExcerpt(long, "unknown feature", 500)).toThrow("No relevant source region");
    const p = project();
    p.plan!.brief!.targetUsers = ["📚".repeat(18000)];
    p.plan!.approvedBriefDigest = briefDigest(p.plan!.brief!);
    expect(() => makeManifest(p, { endpoint: "http://localhost:1234", model: "local", maxContextTokens: 8192 })).toThrow("context");
    const q = project();
    q.plan!.brief!.criteria.push({ id: "AC-002", outcome: "Filter records", verification: "manual", progress: "pending" });
    q.plan!.approvedBriefDigest = briefDigest(q.plan!.brief!);
    expect(() => makeManifest(q, { endpoint: "http://localhost:1234", model: "local", maxContextTokens: 8192 })).toThrow("Select an approved file");
    expect(makeManifest(q, { endpoint: "http://localhost:1234", model: "local", maxContextTokens: 8192,
      mappings: [{ stepId: "s1", file: "src/App.jsx", criteria: ["AC-001", "AC-002"] }] }).steps[0].requirementIds).toEqual(["AC-001", "AC-002"]);
  });
});