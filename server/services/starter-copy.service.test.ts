import { describe, expect, it } from "vitest";
import { assembleProvenStarter } from "./proven-starters.service";
import { rekeyStarterCopy } from "./starter-copy.service";
import { MemoryStorage } from "../storage";
import { createHash } from "node:crypto";

const uuid = "5982e949-4082-4baf-9c37-84fa52418394";

describe("browser-local starter cloning", () => {
  it("rekeys only a verified first-party source and keeps original source and user templates unchanged", () => {
    const assembled = assembleProvenStarter("internal-records", uuid);
    const originalFiles = JSON.stringify(assembled.files);
    const originalCode = assembled.code;
    const copied = rekeyStarterCopy(assembled.code, assembled.files)!;
    expect(copied.generatedCode).not.toBe(originalCode);
    expect(copied.generatedCode).not.toContain(`localforge-starter:${uuid}`);
    expect(copied.generatedFiles.find(file => file.path === "src/App.jsx")?.content).toBe(copied.generatedCode);
    const originalManifest = JSON.parse(assembled.files.find(file => file.path === "localforge-starter.json")!.content);
    const nextManifest = JSON.parse(copied.generatedFiles.find(file => file.path === "localforge-starter.json")!.content);
    expect(nextManifest.releaseSha256).toBe(originalManifest.releaseSha256);
    expect(nextManifest.sourceSha256).toBe(createHash("sha256").update(copied.generatedCode).digest("hex"));
    expect(nextManifest.copyData).toContain("independent browser-local");
    expect(JSON.stringify(assembled.files)).toBe(originalFiles);
    expect(assembled.code).toBe(originalCode);
    expect(rekeyStarterCopy("const a = 1;", [{ path: "App.jsx", content: "const a = 1;" }])).toBeUndefined();
  });

  it("refuses stale or missing metadata rather than inheriting the original data namespace", () => {
    const assembled = assembleProvenStarter("project-tracker", uuid);
    expect(() => rekeyStarterCopy(assembled.code, [])).toThrow(/provenance is missing/);
    expect(() => rekeyStarterCopy(assembled.code + "\n// edited", assembled.files)).toThrow(/out of sync/);
    expect(() => rekeyStarterCopy(assembled.code, assembled.files.map(file =>
      file.path === "localforge-starter.json" ? { ...file, content: "{bad" } : file))).toThrow(/manifest is invalid/);
  });

  it("fork and save-as-template/use create distinct empty namespaces without modifying original or ordinary user templates", async () => {
    const store = new MemoryStorage();
    const assembled = assembleProvenStarter("workflow-dashboard", uuid);
    const source = await store.createProject({
      name: "Source", messages: [], generatedCode: assembled.code, generatedFiles: assembled.files,
    });
    const fork = (await store.forkProject(source.id, "Fork"))!;
    const template = await store.createProjectTemplate({
      name: "Saved starter", description: "Private", category: "productivity",
      coverImage: null, sourceProjectId: source.id, tags: [],
      generatedCode: source.generatedCode, generatedFiles: source.generatedFiles, dataModel: null,
    });
    const first = (await store.createProjectFromTemplate(template.id, "Copy one"))!;
    const second = (await store.createProjectFromTemplate(template.id, "Copy two"))!;
    const keys = [source, fork, first, second].map(p =>
      p.generatedCode!.match(/const STORAGE_KEY = "([^"]+)"/)![1]);
    expect(new Set(keys).size).toBe(4);
    expect((await store.getProject(source.id))?.generatedCode).toBe(assembled.code);
    expect((await store.getProjectTemplate(template.id))?.generatedCode).toBe(assembled.code);
    const normal = await store.createProjectTemplate({
      name: "Ordinary", description: "Unrelated", category: "other", coverImage: null,
      sourceProjectId: null, tags: [], generatedCode: "const a = 1;", generatedFiles: [], dataModel: null,
    });
    expect((await store.createProjectFromTemplate(normal.id, "Ordinary copy"))?.generatedCode).toBe("const a = 1;");
  });
});