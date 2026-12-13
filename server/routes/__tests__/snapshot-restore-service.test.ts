import { beforeEach, describe, expect, it, vi } from "vitest";

const fakeStorage = {
  withProjectTransaction: vi.fn(),
  getProjectSnapshot: vi.fn(),
  getProject: vi.fn(),
  getProjectSnapshots: vi.fn(),
  createProjectSnapshot: vi.fn(),
  updateProject: vi.fn(),
};
vi.mock("../../storage", () => ({ storage: fakeStorage }));
vi.mock("../../lib/event-bus", () => ({ eventBus: { on: vi.fn() } }));
vi.mock("../../lib/logger", () => ({
  default: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

const { snapshotService } = await import("../../services/snapshot.service");
beforeEach(() => {
  vi.resetAllMocks();
  fakeStorage.withProjectTransaction.mockImplementation((_id, work) => work(fakeStorage));
});

describe("snapshot restore service with isolated persistence", () => {
  it("does not read or write another project's snapshot", async () => {
    fakeStorage.getProjectSnapshot.mockResolvedValue({ id: "foreign", projectId: "b", snapshotNumber: 1 });
    expect(await snapshotService.restoreSnapshot("a", "foreign")).toBeNull();
    expect(fakeStorage.getProject).not.toHaveBeenCalled();
    expect(fakeStorage.updateProject).not.toHaveBeenCalled();
    expect(fakeStorage.createProjectSnapshot).not.toHaveBeenCalled();
  });

  it("replays the target in sequence and writes only to the requested project", async () => {
    const first = {
      id: "s1", projectId: "a", snapshotNumber: 1,
      fileDiff: { added: [{ path: "App.tsx", content: "one" }, { path: "old.ts", content: "old" }], modified: [], deleted: [] },
    };
    const second = {
      id: "s2", projectId: "a", snapshotNumber: 2,
      fileDiff: { added: [{ path: "new.ts", content: "new" }], modified: [{ path: "App.tsx", content: "two", previousContent: "one" }], deleted: [{ path: "old.ts", previousContent: "old" }] },
    };
    fakeStorage.getProjectSnapshot.mockResolvedValue(first);
    fakeStorage.getProject.mockResolvedValue({ generatedCode: "current", generatedFiles: [{ path: "App.tsx", content: "current" }], plan: { summary: "unchanged" } });
    fakeStorage.getProjectSnapshots.mockResolvedValue([second, first]); // repository returns newest first
    fakeStorage.createProjectSnapshot.mockResolvedValue({ id: "restored", projectId: "a" });
    fakeStorage.updateProject.mockResolvedValue({ id: "a", generatedFiles: first.fileDiff.added, generatedCode: "one" });
    const result = await snapshotService.restoreSnapshot("a", "s1");
    expect(result).toEqual({ success: true, restoredFiles: first.fileDiff.added });
    expect(fakeStorage.createProjectSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      projectId: "a", trigger: "restore",
      fileDiff: expect.objectContaining({ added: [{ path: "old.ts", content: "old" }] }),
    }));
    expect(fakeStorage.updateProject).toHaveBeenCalledWith("a", {
      generatedFiles: first.fileDiff.added,
      generatedCode: "one",
    });
    expect(fakeStorage.createProjectSnapshot).toHaveBeenCalledTimes(2);
    expect(fakeStorage.createProjectSnapshot.mock.calls[0][0].fileDiff.checkpoint.generatedCode).toBe("current");
  });

  it("propagates capture write failures instead of reporting no changes", async () => {
    fakeStorage.getProject.mockResolvedValue({ messages: [], generatedFiles: [] });
    fakeStorage.getProjectSnapshots.mockResolvedValue([]);
    fakeStorage.createProjectSnapshot.mockRejectedValue(new Error("disk failure"));
    await expect(snapshotService.captureSnapshot("a", "manual_edit", "save")).rejects.toThrow("disk failure");
  });

  it("captures context-only changes and restores exact checkpoint fields", async () => {
    const checkpoint = {
      formatVersion: 1, messages: [], generatedCode: "separate entry",
      generatedFiles: [{ path: "other.ts", content: "file", language: "typescript" }],
      plan: undefined, dataModel: undefined,
    };
    const target = { id: "s", projectId: "a", snapshotNumber: 1, fileDiff: { added: [], modified: [], deleted: [], checkpoint } };
    fakeStorage.getProjectSnapshot.mockResolvedValue(target);
    fakeStorage.getProjectSnapshots.mockResolvedValue([target]);
    fakeStorage.getProject.mockResolvedValue({ ...checkpoint, messages: [{ content: "changed" }], plan: { summary: "new" } });
    fakeStorage.createProjectSnapshot.mockResolvedValue({ id: "new" });
    await snapshotService.captureSnapshot("a", "manual_edit", "context");
    expect(fakeStorage.createProjectSnapshot).toHaveBeenCalledTimes(1);
    fakeStorage.updateProject.mockResolvedValue(checkpoint);
    await snapshotService.restoreSnapshot("a", "s");
    expect(fakeStorage.updateProject).toHaveBeenCalledWith("a", {
      messages: [], generatedCode: "separate entry", generatedFiles: checkpoint.generatedFiles,
      plan: undefined, dataModel: undefined,
    });
  });

  it("recognizes unchanged persisted checkpoints even when JSON omitted undefined fields", async () => {
    const project = { messages: [], generatedFiles: [], generatedCode: "" };
    fakeStorage.getProject.mockResolvedValue(project);
    fakeStorage.getProjectSnapshots.mockResolvedValue([{
      id: "s", snapshotNumber: 1,
      fileDiff: { added: [], modified: [], deleted: [], checkpoint: { ...project, formatVersion: 1 } },
    }]);
    expect(await snapshotService.captureSnapshot("a", "manual_edit", "unchanged")).toBeNull();
    expect(fakeStorage.createProjectSnapshot).not.toHaveBeenCalled();
  });

  it("pages through all legacy history instead of imposing a replay cap", async () => {
    const snapshots = Array.from({ length: 100001 }, (_, i) => ({
      id: `s${i}`, projectId: "a", snapshotNumber: i + 1,
      fileDiff: { added: i === 0 ? [{ path: "App.tsx", content: "oldest" }] : [], modified: [], deleted: [] },
    })).reverse();
    const target = snapshots[snapshots.length - 1];
    fakeStorage.getProjectSnapshot.mockResolvedValue(target);
    fakeStorage.getProjectSnapshots.mockImplementation((_id, limit, offset) => Promise.resolve(snapshots.slice(offset, offset + limit)));
    fakeStorage.getProject.mockResolvedValue({ messages: [], generatedFiles: [] });
    fakeStorage.updateProject.mockResolvedValue({ messages: [], generatedFiles: target.fileDiff.added });
    fakeStorage.createProjectSnapshot.mockResolvedValue({ id: "new" });
    expect(await snapshotService.restoreSnapshot("a", target.id)).toEqual({ success: true, restoredFiles: target.fileDiff.added });
    expect(fakeStorage.getProjectSnapshots).toHaveBeenCalledTimes(101);
  });
});