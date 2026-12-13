import { describe, expect, it, vi } from "vitest";

// Explicitly prevent any connection to the application's external database.
vi.mock("../db", () => ({ db: null }));
vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
import { MemoryStorage } from "../storage";

describe("version storage isolation and fidelity", () => {
  it("serializes concurrent version allocation and rolls back failed snapshot transactions", async () => {
    const storage = new MemoryStorage();
    const project = await storage.createProject({ name: "A", messages: [] });
    const versions = await Promise.all(Array.from({ length: 30 }, () => storage.createVersion(project.id, "save")));
    expect(versions.map(v => v!.version)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    await expect(storage.withProjectTransaction(project.id, async store => {
      await store.updateProject(project.id, { generatedCode: "partial" });
      await store.createProjectSnapshot({ projectId: project.id, trigger: "manual_edit", label: "partial", fileDiff: { added: [], modified: [], deleted: [] } });
      throw new Error("failed");
    })).rejects.toThrow("failed");
    expect((await storage.getProject(project.id))!.generatedCode).toBeUndefined();
    expect(await storage.getProjectSnapshots(project.id)).toEqual([]);
    expect(await storage.createVersion(project.id, "after rollback")).toMatchObject({ version: 31 });
  });
  it("restores deep captured state, including the plan, without sharing mutable references", async () => {
    const storage = new MemoryStorage();
    const a = await storage.createProject({ name: "A", messages: [], generatedFiles: [] });
    const b = await storage.createProject({ name: "B", messages: [], generatedFiles: [] });
    const original = {
      messages: [{ id: "m", role: "user", content: "original", timestamp: 1 }],
      generatedCode: "old",
      generatedFiles: [{ path: "App.tsx", content: "old" }, { path: "Other.tsx", content: "also old" }],
      dataModel: { entities: [{ name: "thing" }] },
      plan: { summary: "old plan" },
    };
    await storage.updateProject(a.id, original as any);
    const version = (await storage.createVersion(a.id, "checkpoint"))!;
    original.generatedFiles[0].content = "mutated caller value";
    await storage.updateProject(a.id, {
      messages: [],
      generatedCode: "new",
      generatedFiles: [{ path: "App.tsx", content: "new" }],
      plan: null,
    } as any);

    expect(await storage.restoreVersion(b.id, version.id)).toBeUndefined();
    expect(await storage.getProject(b.id)).toMatchObject({ generatedFiles: [] });
    const restored = (await storage.restoreVersion(a.id, version.id))!;
    expect(restored).toMatchObject({
      messages: [{ content: "original" }],
      generatedCode: "old",
      generatedFiles: [{ content: "old" }, { content: "also old" }],
      plan: { summary: "old plan" },
      dataModel: { entities: [{ name: "thing" }] },
    });
    restored.generatedFiles![0].content = "mutated restore result";
    expect((await storage.restoreVersion(a.id, version.id))!.generatedFiles![0].content).toBe("old");
  });

  it("atomically scopes deletion to the project, even after another project's lookup", async () => {
    const storage = new MemoryStorage();
    const a = await storage.createProject({ name: "A", messages: [] });
    const b = await storage.createProject({ name: "B", messages: [] });
    const version = (await storage.createVersion(a.id, "checkpoint"))!;
    expect(await storage.getProjectVersions(a.id)).toHaveLength(1);
    expect(await storage.deleteVersion(b.id, version.id)).toBe(false);
    expect(await storage.getProjectVersions(a.id)).toHaveLength(1);
    expect(await storage.deleteVersion(a.id, version.id)).toBe(true);
    expect(await storage.deleteVersion(a.id, version.id)).toBe(false);
  });

  it("allows only one of two concurrent deletes to claim success", async () => {
    const storage = new MemoryStorage();
    const project = await storage.createProject({ name: "A", messages: [] });
    const version = (await storage.createVersion(project.id, "checkpoint"))!;
    const outcomes = await Promise.all([
      storage.deleteVersion(project.id, version.id),
      storage.deleteVersion(project.id, version.id),
    ]);
    expect(outcomes.sort()).toEqual([false, true]);
  });
});