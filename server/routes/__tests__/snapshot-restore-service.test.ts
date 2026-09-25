import { beforeEach, describe, expect, it, vi } from "vitest";

const fakeStorage = {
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
beforeEach(() => vi.resetAllMocks());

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
    fakeStorage.updateProject.mockResolvedValue({ id: "a" });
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
  });
});